package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
)

type manifest struct {
	Name         string
	Dependencies []string
	Plugins      []struct{ Name string }
}

func read(t *testing.T, p string) manifest {
	t.Helper()
	raw, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	var m manifest
	if err = json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	return m
}
func TestCatalog(t *testing.T) {
	for _, p := range []string{".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json"} {
		m := read(t, p)
		if m.Name != "bytedesk-hq" || len(m.Plugins) != 2 || m.Plugins[0].Name != "agent-bus" || m.Plugins[1].Name != "hq" {
			t.Fatal(p)
		}
	}
	for _, p := range []string{"agent-bus", "hq"} {
		for _, client := range []string{"claude", "codex"} {
			m := read(t, filepath.Join("plugins", p, "."+client+"-plugin", "plugin.json"))
			if m.Name != p {
				t.Fatal(p)
			}
			if client == "claude" && p == "hq" && !slices.Contains(m.Dependencies, "agent-bus") {
				t.Fatal("missing local dependency")
			}
		}
	}
}
func TestNoImplicitServer(t *testing.T) {
	cmd := exec.Command("node", "--input-type=module", "-e", `import {isAutoSetupDisabled} from "./plugins/agent-bus/scripts/detect-state.mjs";
 if(!isAutoSetupDisabled({})) throw Error("automatic NATS startup enabled")`)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatal(string(out), err)
	}
}

func TestPinnedAgentBusDownloads(t *testing.T) {
	raw, err := os.ReadFile("plugins/hq/runtime/repos/Helms-AI/agent-bus/releases/latest")
	if err != nil {
		t.Fatal(err)
	}
	var meta struct {
		Assets []struct {
			Name string
			URL  string `json:"browser_download_url"`
		}
	}
	if json.Unmarshal(raw, &meta) != nil || len(meta.Assets) != 9 {
		t.Fatal("expected release verification files and all six platform archives")
	}
	for _, asset := range meta.Assets {
		if asset.URL != "https://github.com/Helms-AI/agent-bus/releases/download/v2.18.0/"+asset.Name {
			t.Fatal("unexpected download", asset.Name)
		}
	}
}
