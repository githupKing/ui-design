package ecosystem

import (
	"testing"

	"example.com/design-workbench/server/internal/model"
	"github.com/google/uuid"
)

func TestPrivateReviewMetadata(t *testing.T) {
	owner, other, source, submission := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	p := model.CommunityResource{OwnerID: owner, FileID: source, SubmissionID: &submission, ReviewNote: "owner only", Author: "作者"}
	if c := communityInfo(p, owner); c.ReviewNote == "" || c.SubmissionId != submission.String() {
		t.Fatal("owner cannot see their submission")
	}
	if c := communityInfo(p, other); c.ReviewNote != "" || c.SubmissionId != "" || c.FileId != source.String() || c.Author != "作者" {
		t.Fatal("incorrect public credit or review metadata")
	}
	plugin := model.DesignPlugin{OwnerID: owner, ReviewNote: "owner only"}
	if pluginInfo(plugin, owner).ReviewNote == "" || pluginInfo(plugin, other).ReviewNote != "" {
		t.Fatal("incorrect plugin review visibility")
	}
}
