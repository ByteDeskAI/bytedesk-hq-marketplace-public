package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func copyPackage(src, dst string) error {
	return filepath.WalkDir(src, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		dest := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(dest, 0755)
		}
		if !d.Type().IsRegular() {
			return fmt.Errorf("refuse special file %s", path)
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if filepath.ToSlash(rel) == "scripts/detect-state.mjs" {
			marker := []byte("export function isAutoSetupDisabled(env = process.env) {")
			if bytes.Count(data, marker) != 1 {
				return fmt.Errorf("upstream setup guard changed")
			}
			data = bytes.Replace(data, marker, []byte(string(marker)+"\n  // ByteDesk HQ waits for an explicit setup_install action.\n  if (!isTruthyEnv(env.AGENT_BUS_AUTO_SETUP)) return true;"), 1)
		}
		return os.WriteFile(dest, data, 0644)
	})
}
func build(out string) error {
	const checkout = ".build/helms"
	tree, err := exec.Command("git", "-C", checkout, "rev-parse", "HEAD:plugins/agent-bus").Output()
	if err != nil || strings.TrimSpace(string(tree)) != "2148ce12faac979dd4a9b75fc3a7f293814c990c" {
		return fmt.Errorf("expected reviewed Agent Bus tree")
	}
	if err := copyPackage(checkout+"/plugins/agent-bus", filepath.Join(out, "agent-bus")); err != nil {
		return err
	}
	if err := copyPackage("source/hq", filepath.Join(out, "hq")); err != nil {
		return err
	}
	runtime := filepath.Join(out, "hq", "runtime")
	if err := os.Mkdir(runtime, 0755); err != nil {
		return err
	}
	for _, name := range []string{"LICENSE", "scripts/bootstrap.mjs", "scripts/locate-binary.mjs", "scripts/detect-state.mjs", "scripts/spi-port.mjs"} {
		data, err := os.ReadFile(filepath.Join(out, "agent-bus", name))
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(runtime, filepath.Base(name)), data, 0644); err != nil {
			return err
		}
	}
	return pinRelease(runtime)
}

type releaseAsset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
}
type releaseIndex struct {
	Assets []releaseAsset `json:"assets"`
}

// Only metadata is bundled. The upstream installer still checks the detached
// signature and verifies the manifest and archive hashes before installation.
func pinRelease(runtime string) error {
	const base = "https://github.com/Helms-AI/agent-bus/releases/download/v2.18.0/"
	dir := filepath.Join(runtime, "repos", "Helms-AI", "agent-bus", "releases")
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	names := []string{"release-manifest.json", "checksums.txt", "checksums.txt.sig"}
	for _, platform := range []string{"linux", "darwin", "windows"} {
		ext := ".tar.gz"
		if platform == "windows" {
			ext = ".zip"
		}
		for _, arch := range []string{"arm64", "amd64"} {
			names = append(names, "agent-bus_2.18.0_"+platform+"_"+arch+ext)
		}
	}
	var index releaseIndex
	for _, name := range names {
		index.Assets = append(index.Assets, releaseAsset{Name: name, URL: base + name})
	}
	raw, err := json.MarshalIndent(index, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "latest"), append(raw, '\n'), 0644)
}
func main() {
	if len(os.Args) != 2 {
		panic("provide a fresh output directory")
	}
	if err := os.Mkdir(os.Args[1], 0755); err != nil {
		panic(err)
	}
	if err := build(os.Args[1]); err != nil {
		panic(err)
	}
}
