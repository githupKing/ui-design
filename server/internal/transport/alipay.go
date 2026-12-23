package transport

import (
	"errors"
	"mime"
	"net/http"
	"net/url"
)

func ParseAlipayForm(w http.ResponseWriter, r *http.Request) (url.Values, error) {
	kind, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || kind != "application/x-www-form-urlencoded" || r.URL.RawQuery != "" {
		return nil, errors.New("invalid payment notification")
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64*1024)
	if err = r.ParseForm(); err != nil {
		return nil, err
	}
	if len(r.PostForm) == 0 || len(r.PostForm) > 128 {
		return nil, errors.New("invalid payment notification")
	}
	for _, values := range r.PostForm {
		if len(values) != 1 {
			return nil, errors.New("ambiguous payment notification")
		}
	}
	return r.PostForm, nil
}
