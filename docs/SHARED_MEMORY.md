# Shared memory on a private network

One always-on Memory Map host keeps the encrypted vault and the short-fact index. Laptops, phones, and chat apps with a tailnet connection query that host. Agents recall short facts first and open the source note when they need detail. New facts from chat arrive in the encrypted review inbox. Notes and approved facts stay in one database.

The host builds a nightly brief from the previous local day's approved facts while the vault is unlocked or after the next unlock. The default desktop vault is `Documents/Memory Map Vaults/Xotira.xotira`. The desktop host keeps the 14 most recent automatic daily encrypted snapshots in `Backups`. Use the built-in Markdown mirror to put vault notes in an Obsidian folder. Obsidian Sync can then distribute the Markdown copy to your devices. Edit the authoritative notes on the host. The mirror contains readable Markdown and can contain copies of attachments.

## Start the private MCP host

1. Pick the one computer that holds the vault. Join that computer and the clients to your Tailscale network. Set its tailnet access rules to allow the clients you want to connect.
2. Start Memory Map on the host and enter the host's exact HTTPS tailnet name as the origin. The MCP listener binds to loopback and has its own port. The normal workspace continues to use its existing local address.

   ```sh
   MemoryMap --private-mcp-origin https://desktop.example-tailnet.ts.net
   tailscale serve --bg http://127.0.0.1:8888
   ```

3. Sign in and unlock the workspace. Open **Local agent** from the command palette, then turn on **Grant local agent access**. Turn on **Propose edits** for clients that can send facts to the inbox. Under **Connection**, copy the private MCP address and agent key.
4. Configure each MCP client with the HTTPS address ending in `/mcp` and send the key as an `Authorization: Bearer …` header. Keep the connector inside the tailnet and use Tailscale Serve. Locking the vault revokes the key. After a host restart, unlock the workspace and update clients with the new key.

Clients that can only connect from a vendor's cloud need a local client or gateway on the tailnet. They can't resolve the host through a public MCP connector. The included stdio bridge works with the local loopback address on the host.

## Run the model locally

Start a compatible GGUF model with a recent `llama-server` and configure Memory Map's **Local model** provider with the same alias. The app connects only to loopback and streams the model's answer after you review the context being provided. Agents can query MCP independently of the model.

```sh
llama-server -m /path/to/model.gguf --alias memory-map-local --host 127.0.0.1 --port 8080
```

Use `http://127.0.0.1:8080/v1` as the base URL and `memory-map-local` as the model name. Connect other local clients to the same listener using those settings.

## Keep a Linux host running

For an unattended Linux desktop, use a systemd user service with `Restart=on-failure` and `WatchdogSec=10min`. The app sends the watchdog heartbeat from its server loop. Put these settings in the host's user service and use the actual install path and tailnet hostname.

```ini
[Unit]
Description=Memory Map vault and private MCP
After=network-online.target

[Service]
Type=notify
NotifyAccess=all
RuntimeDirectory=memory-map
ExecStartPre=/usr/bin/rm -f %t/memory-map/launcher-url
ExecStart=%h/.local/bin/MemoryMap --no-browser --ready-file %t/memory-map/launcher-url --private-mcp-origin https://desktop.example-tailnet.ts.net
StandardOutput=null
Restart=on-failure
RestartSec=10
WatchdogSec=10min

[Install]
WantedBy=default.target
```

Open the URL in the owner-only launcher file on the host to unlock the workspace. Vault auto-lock and the approval inbox apply in this mode too.

[Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) · [llama.cpp server](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) · [MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
