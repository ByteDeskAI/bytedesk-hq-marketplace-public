// Test-only gh replacement for platforms without executable shell scripts.
package main

import (
	"os"
	"os/exec"
)

func main() {
	cmd := exec.Command(os.Getenv("TEST_NODE"), append([]string{os.Getenv("TEST_GH_FIXTURE")}, os.Args[1:]...)...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if cmd.Run() != nil {
		os.Exit(1)
	}
}
