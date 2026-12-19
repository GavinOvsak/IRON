# Iron Deficiency & IV Iron Clinical Pathway

Static clinical pathway calculator configured for **GitHub Pages** with an embed-only URL password gate.

## How the Access Gate Works

The calculator only displays when **both** conditions are met:

1. **Embedded in an `<iframe>`** (`window.self !== window.top`) — visiting the URL directly in a browser tab shows the institutional notice even if the password is present.
2. **Matching URL password** — the query string includes `?access=<password>`.

> **Security note:** This is a client-side convenience screen for static hosting, not cryptographic authentication. Anyone who can view the repository or page source can read the password.

## Deploying to GitHub Pages

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select branch **`main`** and folder **`/ (root)`**, then click **Save**.
5. Wait a minute for GitHub Pages to publish at:
   `https://gavinovsak.github.io/IRON/`

## Embedding the Calculator

Use the URL with the `?access=` query parameter inside an iframe (e.g., SharePoint Embed web part):

```html
<iframe
  src="https://gavinovsak.github.io/IRON/?access=iron-pathway-internal"
  title="Iron Deficiency Clinical Pathway"
  width="100%"
  height="900"
  style="border: 0;"
></iframe>
```

Existing links pointing to `/calculator.html?access=...` automatically redirect to `/?access=...`.

## Changing the Password or Restricting Embedder Hosts

Edit `ACCESS_CONFIG` in [`access.js`](./access.js):

```js
export const ACCESS_CONFIG = Object.freeze({
  paramName: 'access',
  accessKey: 'iron-pathway-internal',
  allowedEmbedHosts: [], // e.g. ['*.sharepoint.com']
});
```

## Running Automated Tests

Requires Node.js 22+ (no external packages needed):

```sh
npm test
```
