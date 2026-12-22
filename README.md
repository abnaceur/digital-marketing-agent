# Digital Marketing Agent

Turn a research note and a folder of media into a draft an editor can check, revise and approve. The agent records where a claim came from and carries editorial feedback into the next planning cycle.

<p align="center">
  <img src="docs/portfolio/marketing.webp" width="552" alt="An orange megaphone with a floating blue heart and three sound rays.">
</p>

[Try it locally](#local-preview) · [Editorial workflow](DEVELOPMENT.md#implemented-workflow) · [Media inboxes](DEVELOPMENT.md#media-inboxes) · [Operations](docs/operations.md)

## Follow a draft

| Step | What happens |
| --- | --- |
| Research | [Source processing](packages/research/) normalizes research and keeps references with each item. |
| Planning | [Strategy](packages/strategy/) connects evidence and media to a campaign. |
| Review | The [editorial dashboard](apps/admin/) brings together variants, supporting evidence and revision requests. |
| Delivery | The [Postiz client](packages/postiz-client/) hands approved content to a separate scheduling service when enabled. |
| Learning | [Analytics](packages/analytics/) returns engagement signals to the next plan. |

## Local preview

Use Node.js 20.11 or newer, pnpm 9, Docker Compose, FFmpeg with FFprobe, OpenSSL and the Codex CLI. Read the [setup guide](DEVELOPMENT.md#quick-start) before connecting any services.

```sh
cp .env.example .env
```

Choose unique administrator passwords in `.env`. Keep `APPROVAL_MODE=MANUAL` and `POSTIZ_SUBMISSION_ENABLED=false` for a dry run. Model-assisted tasks use your own local login.

```sh
codex login --device-auth
./scripts/setup.sh
```

Open the [editorial dashboard](http://localhost:4101/) and use the review queue to inspect a draft. Keep social account authorization inside [Postiz](http://localhost:4007/). The marketing service connects through its API.

## Checks and attribution

Run `pnpm typecheck`, `pnpm lint` and `pnpm test` from the workspace root. The [command reference](DEVELOPMENT.md#commands) covers individual workers and integration checks. See [Postiz upstream and license](DEVELOPMENT.md#postiz-upstream-and-license) for the pinned release and its terms.
