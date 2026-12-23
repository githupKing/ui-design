package model

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

type Plan struct {
	ID, Name          string
	Amount, TeamLimit int64
}

var Plans = []Plan{{"personal", "个人账号", 9900, 3}, {"company", "公司账号", 59900, 10}}

func FindPlan(id string) (Plan, bool) {
	for _, p := range Plans {
		if p.ID == id {
			return p, true
		}
	}
	return Plan{}, false
}

type AccountSubscription struct {
	UserID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	Plan                 string
	ExpiresAt, UpdatedAt time.Time
}
type PaymentOrder struct {
	ID                      uuid.UUID `gorm:"type:uuid;primaryKey"`
	UserID, ClientRequestID uuid.UUID
	Plan                    string
	Amount                  int64
	Status, AppID, SellerID string
	TradeNo                 *string
	CreatedAt, ExpiresAt    time.Time
	PaidAt, LastQueryAt     *time.Time
	Resolution              OrderResolution `gorm:"foreignKey:OrderID;references:ID"`
	Refunds                 []PaymentRefund `gorm:"foreignKey:OrderID;references:ID"`
}
type Billing struct {
	Subscription          AccountSubscription
	Active                bool
	OwnedTeams, TeamLimit int64
	Orders                []PaymentOrder
	TestSubscription      bool
	TestPlanUsed          bool
}

func (r *Workbench) Billing(ctx context.Context, user uuid.UUID) (Billing, error) {
	db := r.DB.WithContext(ctx)
	result := Billing{Orders: []PaymentOrder{}}
	if _, e := activeUser(db, user); e != nil {
		return result, e
	}
	e := db.Where("user_id = ?", user).First(&result.Subscription).Error
	if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
		return result, e
	}
	result.Active = result.Subscription.ExpiresAt.After(time.Now())
	var trial TestSubscription
	if e = db.First(&trial, "user_id=?", user).Error; e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
		return result, e
	}
	result.TestPlanUsed = trial.UserID != uuid.Nil
	result.TestSubscription = result.TestPlanUsed && trial.Plan == result.Subscription.Plan && trial.ExpiresAt.Equal(result.Subscription.ExpiresAt)
	if p, ok := FindPlan(result.Subscription.Plan); ok {
		result.TeamLimit = p.TeamLimit
	}
	if e = db.Model(&Team{}).Where("owner_id = ?", user).Count(&result.OwnedTeams).Error; e != nil {
		return result, e
	}
	e = preloadOrder(db).Where("user_id = ?", user).Order("created_at DESC, id").Limit(50).Find(&result.Orders).Error
	return result, e
}
func lockAccount(tx *gorm.DB, user uuid.UUID) error {
	var u User
	e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND disabled_at IS NULL", user).First(&u).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		return domain.AuthRequired()
	}
	return e
}
func (r *Workbench) CreateOrder(ctx context.Context, user, request uuid.UUID, planID, app, seller string) (PaymentOrder, error) {
	var order PaymentOrder
	p, ok := FindPlan(planID)
	if !ok {
		return order, domain.Invalid("套餐不存在")
	}
	if app == "" || seller == "" {
		return order, domain.Invalid("支付尚未配置")
	}
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		e := tx.Where("user_id = ? AND client_request_id = ?", user, request).First(&order).Error
		if e == nil {
			if order.Plan != planID {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		var pending int64
		if e = tx.Model(&PaymentOrder{}).Where("user_id = ? AND status = 'pending'", user).Count(&pending).Error; e != nil {
			return e
		}
		if pending > 0 {
			return domain.Invalid("请先完成或核对已有待支付订单，避免重复购买")
		}
		var subscription AccountSubscription
		e = tx.Where("user_id = ?", user).First(&subscription).Error
		if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		if subscription.Plan == "company" && subscription.ExpiresAt.After(time.Now()) && planID == "personal" {
			return domain.Invalid("公司套餐有效期内不支持降级，可到期后购买个人套餐")
		}
		now := time.Now().UTC()
		order = PaymentOrder{ID: uuid.New(), UserID: user, ClientRequestID: request, Plan: p.ID, Amount: p.Amount, Status: "pending", AppID: app, SellerID: seller, CreatedAt: now, ExpiresAt: now.Add(30 * time.Minute)}
		if e := tx.Create(&order).Error; e != nil {
			return e
		}
		return enqueueBillingJob(tx, order.ID, nil)
	})
	return order, err
}
func (r *Workbench) Order(ctx context.Context, user, id uuid.UUID) (PaymentOrder, error) {
	var order PaymentOrder
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return order, e
	}
	e := preloadOrder(db).Where("id = ? AND user_id = ?", id, user).First(&order).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.NotFound()
	}
	return order, e
}
func (r *Workbench) ClaimOrderQuery(ctx context.Context, user, id uuid.UUID) (PaymentOrder, bool, error) {
	order, e := r.Order(ctx, user, id)
	if e != nil || order.Status != "pending" {
		return order, false, e
	}
	now := time.Now().UTC()
	q := r.DB.WithContext(ctx).Model(&PaymentOrder{}).Where("id = ? AND status = 'pending' AND (last_query_at IS NULL OR last_query_at < ?)", id, now.Add(-8*time.Second)).Update("last_query_at", now)
	return order, q.RowsAffected == 1, q.Error
}

// ApplyPayment accepts only verified provider results. Manual review uses ResolveOrder with an audit record.
func (r *Workbench) ApplyPayment(ctx context.Context, result payments.Result) error {
	id, e := uuid.Parse(result.OrderID)
	if e != nil || payments.TradeID(id.String()) != result.OrderID {
		return domain.Invalid("支付订单标识无效")
	}
	var initial PaymentOrder
	if e = r.DB.WithContext(ctx).First(&initial, "id = ?", id).Error; e != nil {
		if errors.Is(e, gorm.ErrRecordNotFound) {
			return domain.NotFound()
		}
		return e
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Account lock also serializes quota checks, renewals and purchases for different orders.
		var u User
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&u, "id = ?", initial.UserID).Error; e != nil {
			return e
		}
		var order PaymentOrder
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&order, "id = ?", id).Error; e != nil {
			return e
		}
		if result.AppID != order.AppID || result.SellerID != order.SellerID || result.Amount != order.Amount || result.TradeNo == "" || len(result.TradeNo) > 128 {
			return domain.Invalid("支付订单校验失败")
		}
		if order.TradeNo != nil && *order.TradeNo != result.TradeNo {
			return domain.Invalid("支付流水与订单不一致")
		}
		if order.Status == "paid" || order.Status == "review" || order.Status == "resolved" || order.Status == "refunded" {
			return nil
		}
		switch result.Status {
		case "TRADE_CLOSED":
			return tx.Model(&order).Updates(map[string]any{"status": "closed", "trade_no": result.TradeNo}).Error
		case "WAIT_BUYER_PAY":
			return nil
		case "TRADE_SUCCESS", "TRADE_FINISHED":
		default:
			return domain.Invalid("未知支付状态")
		}
		now := time.Now().UTC()
		var sub AccountSubscription
		e := tx.Where("user_id = ?", order.UserID).First(&sub).Error
		if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		// An older personal order can be confirmed after a company purchase.
		// Record the payment for reconciliation, without downgrading the account
		// or granting a company year at the personal price. Retries stay idempotent.
		if u.DisabledAt != nil || order.Plan == "personal" && sub.Plan == "company" && sub.ExpiresAt.After(now) {
			return tx.Model(&order).Updates(map[string]any{"status": "review", "trade_no": result.TradeNo, "paid_at": now}).Error
		}
		if _, e = grantSubscription(tx, order, sub, now); e != nil {
			return e
		}
		return tx.Model(&order).Updates(map[string]any{"status": "paid", "trade_no": result.TradeNo, "paid_at": now}).Error
	})
}

// Expiration alone never proves a trade unpaid. A verified provider 'not found' query may close it.
func (r *Workbench) CloseMissingOrder(ctx context.Context, user, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Model(&PaymentOrder{}).Where("id = ? AND user_id = ? AND status = 'pending' AND expires_at < ?", id, user, time.Now().Add(-time.Minute)).Update("status", "closed").Error
}
