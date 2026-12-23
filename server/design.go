package main

import (
	"context"
	"example.com/design-workbench/server/internal/config"
	"example.com/design-workbench/server/internal/handler"
	"example.com/design-workbench/server/internal/handler/realtime"
	"example.com/design-workbench/server/internal/realtimebus"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"flag"
	"fmt"
	"github.com/zeromicro/go-zero/core/conf"
	"github.com/zeromicro/go-zero/rest"
	"github.com/zeromicro/go-zero/rest/httpx"
	"log"
)

var configFile = flag.String("f", "etc/design-api.yaml", "configuration file")

func main() {
	flag.Parse()
	var c config.Config
	conf.MustLoad(*configFile, &c, conf.UseEnv())
	ctx, err := svc.NewServiceContext(c)
	if err != nil {
		log.Fatal(err)
	}
	defer ctx.Close()
	ctx.RealtimeBus = realtimebus.Start(c.Postgres.DataSource, ctx.Realtime.Notify, func(payload string) { realtime.ApplyRemotePresence(ctx, payload) })
	defer ctx.RealtimeBus.Close()
	realtime.SetPresencePublisher(func(payload string) {
		_ = ctx.RealtimeBus.PublishPresence(context.Background(), ctx.Workbench.DB, payload)
	})
	httpx.SetErrorHandlerCtx(transport.ErrorHandler)
	server := rest.MustNewServer(c.RestConf, transport.Options()...)
	defer server.Stop()
	server.Use(transport.Metadata)
	handler.RegisterHandlers(server, ctx)
	realtime.Register(server, ctx)
	fmt.Printf("Design API: http://%s:%d\n", c.Host, c.Port)
	server.Start()
}
