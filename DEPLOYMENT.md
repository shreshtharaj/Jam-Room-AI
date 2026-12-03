# Railway deployment

The frontend cannot provide song analysis or live AI feedback on its own. Deploy
all three services: `frontend`, `backend-node`, and `backend-python`.

## Configure the services

1. Deploy `backend-python` from the `backend-python` directory using its
   Dockerfile. Set `PORT=8002`.
2. Deploy `backend-node` from the `backend-node` directory using its Dockerfile.
   Set:
   - `PYTHON_BACKEND_URL=http://<python-private-domain>:8002`
   - `ALLOWED_ORIGINS=https://<frontend-public-domain>`
3. Deploy `frontend` from the `frontend` directory using its Dockerfile. Set
   these build variables to the public Node backend URL (do not add a port):
   - `VITE_API_URL=https://<node-public-domain>`
   - `VITE_WS_URL=https://<node-public-domain>`

Replace the placeholders with the domains shown by Railway. `VITE_API_URL`
accepts either the backend origin or an origin ending in `/api`. These Vite
variables are read at build time, so redeploy/rebuild the frontend after adding
or changing them. The older `VITE_BACKEND_URL` variable is also accepted as a
fallback for both URLs. The browser must be able to reach the Node backend over
HTTPS; the Node service must reach Python using its Railway private domain.

## Verify

- Open `https://<node-public-domain>/health`; it should return JSON with
  `"status":"ok"`.
- Check the browser console for `[API] Base URL` and `[SOCKET] Backend URL`.
  Both should point to the Node backend, not the frontend domain.
- In the Jam Room, the connection indicator should become `Live`. Grant
  microphone permission and start recording to receive live feedback.
- Upload a song and check the Node and Python service logs if analysis fails.
