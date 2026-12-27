package main

import (
	"context"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx        context.Context
	mu         sync.Mutex
	fullscreen bool
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.mu.Lock()
	a.ctx = ctx
	a.mu.Unlock()
}

func (a *App) ToggleFullscreen() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.ctx == nil {
		return a.fullscreen
	}
	a.fullscreen = !a.fullscreen
	if a.fullscreen {
		runtime.WindowFullscreen(a.ctx)
	} else {
		runtime.WindowUnfullscreen(a.ctx)
	}
	return a.fullscreen
}
