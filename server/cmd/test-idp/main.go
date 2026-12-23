// An explicit test binary; never enabled as an application fallback or deployed publicly.
package main

import (
	"encoding/json"
	"example.com/design-workbench/server/internal/testidp"
	"flag"
	"fmt"
	"net/http"
	"os"
	"time"
)

func main() {
	listen := flag.String("listen", "127.0.0.1:8903", "test service listen address")
	base := flag.String("base", "http://127.0.0.1:8903", "externally reachable test origin")
	callback := flag.String("oidc-callback", "", "exact registered OIDC callback")
	metadata := flag.String("sp-metadata", "", "local SP metadata file")
	private := flag.String("private-config", "", "write generated test client credentials here (0600)")
	flag.Parse()
	password := os.Getenv("DESIGN_TEST_IDP_PASSWORD")
	if len(password) < 12 || *private == "" || *callback == "" {
		fmt.Fprintln(os.Stderr, "set DESIGN_TEST_IDP_PASSWORD (12+ chars), --oidc-callback and --private-config")
		os.Exit(1)
	}
	idp, e := testidp.New(*base, *callback, password)
	if e != nil {
		fmt.Fprintln(os.Stderr, "test IdP initialization failed")
		os.Exit(1)
	}
	idp.SPMetadataFile = *metadata
	raw, _ := json.Marshal(map[string]string{"issuer": *base + "/oidc", "clientId": idp.ClientID, "clientSecret": idp.ClientSecret, "metadataUrl": *base + "/saml/metadata"})
	if e = os.WriteFile(*private, raw, 0600); e != nil {
		fmt.Fprintln(os.Stderr, "cannot write private test client configuration")
		os.Exit(1)
	}
	fmt.Println("Test identity service ready; credentials written to the private config file.")
	server := &http.Server{Addr: *listen, Handler: idp, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second}
	if e = server.ListenAndServe(); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
