package domain

import (
	"context"
	"github.com/google/uuid"
)

const AdminApplicationID = "jiezhou-design"

type AdminAccessUser struct {
	ID            string `json:"id"`
	ApplicationID string `json:"application_id"`
	Username      string `json:"username"`
	Name          string `json:"name"`
	Portal        string `json:"portal"`
	TenantID      string `json:"tenant_id"`
}
type AdminAccess struct {
	User            AdminAccessUser `json:"user"`
	Roles           []string        `json:"roles"`
	PermissionCodes []string        `json:"permission_codes"`
	SuperAdmin      bool            `json:"super_admin"`
	AccessVersion   int64           `json:"access_version"`
}
type BillingIdentity struct {
	ID     uuid.UUID
	Name   string
	Access AdminAccess
}
type billingIdentityKey struct{}

// RBAC actors have their own deterministic namespace, separate from customer IDs.
func NewBillingIdentity(access AdminAccess) BillingIdentity {
	return BillingIdentity{ID: uuid.NewSHA1(uuid.NameSpaceURL, []byte("urn:jiezhou:rbac:"+access.User.ID)), Name: access.User.Name, Access: access}
}
func WithBillingIdentity(ctx context.Context, identity BillingIdentity) context.Context {
	return context.WithValue(ctx, billingIdentityKey{}, identity)
}
func BillingIdentityFrom(ctx context.Context) (BillingIdentity, bool) {
	v, ok := ctx.Value(billingIdentityKey{}).(BillingIdentity)
	return v, ok
}
func (a AdminAccess) Allows(permission string) bool {
	if a.SuperAdmin {
		return true
	}
	for _, code := range a.PermissionCodes {
		if code == permission {
			return true
		}
	}
	return false
}
