package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestGameHandler(t *testing.T) {
	handler := gameHandler(fstest.MapFS{
		"index.html":             {Data: []byte("<title>Voxelia</title>")},
		"src/app.js":             {Data: []byte("export {};")},
		"assets/tahoe/basin.vtz": {Data: []byte{0x1f, 0x8b}},
	})
	for _, tc := range []struct {
		method, path    string
		status          int
		mediaType, body string
	}{
		{"GET", "/", 200, "text/html", "<title>Voxelia</title>"},
		{"GET", "/src/app.js", 200, "text/javascript", "export {};"},
		{"HEAD", "/src/app.js", 200, "text/javascript", ""},
		{"GET", "/assets/tahoe/basin.vtz", 200, "application/octet-stream", "\x1f\x8b"},
		{"POST", "/", 405, "", ""},
		{"GET", "/unknown.html", 404, "text/plain", "404 page not found\n"},
		{"GET", "/src/", 404, "text/plain", "404 page not found\n"},
	} {
		t.Run(tc.method+tc.path, func(t *testing.T) {
			r := httptest.NewRequest(tc.method, tc.path, nil)
			w := httptest.NewRecorder()
			handler(w, r)
			if w.Code != tc.status || !strings.HasPrefix(w.Header().Get("Content-Type"), tc.mediaType) || w.Body.String() != tc.body {
				t.Errorf("status %d, content type %q, body %q", w.Code, w.Header().Get("Content-Type"), w.Body.String())
			}
			if w.Code == http.StatusOK && w.Header().Get("X-Voxelia-Version") != version {
				t.Error("missing game version")
			}
		})
	}
}
