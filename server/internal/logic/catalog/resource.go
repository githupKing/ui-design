package catalog

import (
	"encoding/json"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/types"
)

func Resource(p model.CommunityResource) *types.CommunityInfo {
	tags := []string{}
	_ = json.Unmarshal(p.Tags, &tags)
	submission := ""
	if p.SubmissionID != nil {
		submission = p.SubmissionID.String()
	}
	return &types.CommunityInfo{Id: p.ID.String(), OwnerId: p.OwnerID.String(), FileId: p.FileID.String(), Title: p.Title, Description: p.Description, License: p.License, Thumbnail: p.Thumbnail, Tags: tags, Version: p.Version, Published: p.Published, Author: p.Author, ReviewStatus: p.ReviewStatus, ReviewNote: p.ReviewNote, SubmissionId: submission}
}
