package main

import (
	"context"
	"embed"
	"log"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	appTitle      = "霍州煤电集团亿能电气股份有限公司 · PJG-10(6) 矿用高压真空配电装置三维实训 1.0"
	defaultWidth  = 1440
	defaultHeight = 860
	minWidth      = 960
	minHeight     = 600
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--web-manifest" {
		if err := writeWebManifest(assets, os.Stdout); err != nil {
			log.Fatal(err)
		}
		return
	}

	app := NewApp()

	err := wails.Run(&options.App{
		Title:                    appTitle,
		Width:                    defaultWidth,
		Height:                   defaultHeight,
		MinWidth:                 minWidth,
		MinHeight:                minHeight,
		BackgroundColour:         &options.RGBA{R: 238, G: 241, B: 244, A: 1},
		AssetServer:              &assetserver.Options{Assets: assets},
		OnStartup:                app.startup,
		OnDomReady:               func(ctx context.Context) { runtime.WindowCenter(ctx) },
		Bind:                     []interface{}{app},
		EnableDefaultContextMenu: false,
	})
	if err != nil {
		log.Fatal(err)
	}
}
