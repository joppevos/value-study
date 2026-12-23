# Move Still to the Beelink

Keep GitHub as the code repository. Serve Still and its private reference collection from the Beelink.

1. Pull the revision that includes `scripts/practice-server.mjs` and the Practice catalog. Mount the NAS `art/ref/master-copies` folder read-only.
2. From the repository, run the commands below with Node.js 22. Replace the example path with the mounted folder.
3. Run Still as a systemd service so it starts at boot, after the NAS mount. Use Tailscale Serve for private HTTPS.

```sh
npm ci
npm run build
npm run practice -- '/mnt/media/art/ref/master-copies'
```

Keep Still bound to `127.0.0.1:4174`. If HTTPS port 443 is free on the Beelink, run:

```sh
sudo tailscale serve --bg --https=443 http://127.0.0.1:4174
```

Open the Beelink address from a device on your Tailscale network. Start a Practice study and make sure its reference image loads. After that works, stop the laptop service and retire GitHub Pages.

Journal entries stay in the browser at the old address. They do not appear at the Beelink address.
