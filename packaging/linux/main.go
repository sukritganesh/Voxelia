// Voxelia serves the embedded game on a stable loopback address so browser
// worlds continue to belong to the same origin across launches and upgrades.
package main

import (
	"bytes"
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"strconv"
	"strings"
	"syscall"
	"time"
)

//go:embed web
var bundle embed.FS

// The release builder injects the version from package.json.
var version = "dev"

var contentTypes = map[string]string{
	".html":  "text/html; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".js":    "text/javascript; charset=utf-8",
	".svg":   "image/svg+xml",
	".webp":  "image/webp",
	".vtz":   "application/octet-stream",
	".woff2": "font/woff2",
	".txt":   "text/plain; charset=utf-8",
}

func gameHandler(files fs.FS) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/")
		if name == "" {
			name = "index.html"
		}
		data, err := fs.ReadFile(files, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		if mediaType := contentTypes[path.Ext(name)]; mediaType != "" {
			w.Header().Set("Content-Type", mediaType)
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Voxelia-Version", version)
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
	}
}

// A source server has no version header. Match its actual entry page before
// opening an occupied port. Refuse redirects to keep the check on loopback.
func alreadyRunning(url string, files fs.FS) bool {
	client := &http.Client{
		Timeout:       2 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	response, err := client.Get(url)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return false
	}
	if got := response.Header.Get("X-Voxelia-Version"); got != "" && got != version {
		return false
	}
	index, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, int64(len(index)+1)))
	return err == nil && bytes.Equal(body, index)
}

func openBrowser(url string) {
	if os.Getenv("DISPLAY") == "" && os.Getenv("WAYLAND_DISPLAY") == "" {
		return
	}
	cmd := exec.Command("xdg-open", url)
	if err := cmd.Start(); err != nil {
		fmt.Fprintf(os.Stderr, "Open %s in your browser (%v).\n", url, err)
		return
	}
	go func() {
		if err := cmd.Wait(); err != nil {
			fmt.Fprintf(os.Stderr, "Open %s in your browser (%v).\n", url, err)
		}
	}()
}

func serve(ctx context.Context, port int, launchBrowser bool) error {
	if port < 1 || port > 65535 {
		return fmt.Errorf("port must be between 1 and 65535")
	}
	files, err := fs.Sub(bundle, "web")
	if err != nil {
		return err
	}
	address := net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
	url := "http://" + address
	listener, err := net.Listen("tcp4", address)
	if errors.Is(err, syscall.EADDRINUSE) {
		if !alreadyRunning(url, files) {
			return fmt.Errorf("port %d is occupied; close the existing server or choose another port with --port (each port has separate browser saves)", port)
		}
		fmt.Printf("Voxelia is already running at %s\n", url)
		if launchBrowser {
			openBrowser(url)
		}
		return nil
	}
	if err != nil {
		return fmt.Errorf("listen on %s: %w", address, err)
	}
	server := &http.Server{Handler: gameHandler(files), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: time.Minute}
	stopped := make(chan error, 1)
	go func() { stopped <- server.Serve(listener) }()
	fmt.Printf("Play Voxelia at %s\nPress Ctrl+C to stop.\n", url)
	if launchBrowser {
		openBrowser(url)
	}
	select {
	case err := <-stopped:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

func main() {
	port := flag.Int("port", 4173, "local HTTP port (each port has separate browser saves)")
	noBrowser := flag.Bool("no-browser", false, "print the local URL without opening a browser")
	showVersion := flag.Bool("version", false, "print the Voxelia version and exit")
	flag.Parse()
	if flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	if *showVersion {
		fmt.Println("Voxelia", version)
		return
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := serve(ctx, *port, !*noBrowser); err != nil {
		fmt.Fprintln(os.Stderr, "Voxelia:", err)
		os.Exit(1)
	}
}
