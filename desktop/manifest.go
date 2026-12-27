package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"io/fs"
)

func writeWebManifest(assets fs.FS, out io.Writer) error {
	root, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		return err
	}
	hashes := make(map[string]string)
	err = fs.WalkDir(root, ".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		data, err := fs.ReadFile(root, path)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(data)
		hashes[path] = hex.EncodeToString(sum[:])
		return nil
	})
	if err != nil {
		return err
	}
	return json.NewEncoder(out).Encode(hashes)
}
