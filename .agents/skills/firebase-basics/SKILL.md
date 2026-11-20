---
name: firebase-basics
description: >-
  Provides Firebase SDK and CLI guidance for this Nx workspace and local emulator workflows. Use the repository's pinned Firebase CLI and Nx targets. Never log in, select/link/create a live project, or download remote app configuration without explicit user authorization. For service-specific Firebase implementation, follow official documentation and repository safeguards.
metadata:
  author: Google LLC
  category: CloudInfrastructureAndServices
  version: "1.0.0"
---

# Nx Workspace and Safety Rules

- This repository uses the modular Firebase Web SDK (`firebase`) and pinned
  `firebase-tools` dependency. Use `pnpm exec firebase`, never `npx` or a
  globally installed/latest Firebase CLI.
- The local-only project is `demo-tankos`. Start Auth, Firestore and Storage
  through `pnpm nx run tankos:firebase-emulators`; do not run emulator services
  directly if an Nx target exists.
- No Firebase login is needed for the demo emulators. Do not inspect or change
  the user's Firebase authentication state as part of local setup.
- Never log in, link/select a real project, create cloud resources, deploy, or
  retrieve remote app configuration unless the user explicitly authorizes that
  specific action. If a task requires a live project and none was authorized,
  stop before any remote operation and ask for authorization.
- Firestore and Storage rules are deny-by-default. Do not weaken them to make a
  local flow pass without an explicit security review.
- OpenCode's Firebase MCP is intentionally limited to official documentation
  search and retrieval. Do not add project-management, deployment, or data
  mutation tools without explicit user approval.
- The upstream `firebase/agent-skills` repository does not currently publish
  `firebase-local-env-setup` as a separately installable skill. This skill and
  `docs/firebase/README.md` document the local setup instead.

# Firebase Usage Principles

Adhere to these principles:

1. **Use the repository-pinned CLI:** Run CLI commands as `pnpm exec firebase`
   so the workspace's locked version is used. Run task workflows through Nx.
1. **Prioritize official knowledge:** For any Firebase-related knowledge,
   consult the `developerknowledge_search_documents` MCP tool before falling
   back to Google Search or your internal knowledge base. Including "Firebase"
   in your search query significantly improves relevance.
1. **Follow service-specific official guidance:** Consult official Firebase
   documentation via the documentation-only MCP for implementation details.
   No service-specific implementation is authorized or configured by this
   foundational skill.
1. **Keep remote operations explicit:** Firebase documentation may describe
   login, project selection, remote APIs, SDK-config downloads, and deployment;
   those are not permission to perform such operations. Ask the user first.
1. **Keep Plugin / Agent Skills updated:** Since Firebase best practices evolve
   quickly, regularly check for and install updates to their Firebase plugin or
   Agent Skills. Similarly, if you encounter issues with outdated tools or
   commands, follow the steps below based on your agent environment:
   - **Antigravity**: Follow
     [references/refresh/antigravity.md](references/refresh/antigravity.md)
   - **Gemini CLI**: Follow
     [references/refresh/gemini-cli.md](references/refresh/gemini-cli.md)
   - **Claude Code**: Follow
     [references/refresh/claude.md](references/refresh/claude.md)
   - **Cursor**: Follow
     [references/refresh/other-agents.md](references/refresh/other-agents.md)
   - **Android Studio**: Follow
     [references/refresh/android_studio.md](references/refresh/android_studio.md)
   - **Others**: Follow
     [references/refresh/other-agents.md](references/refresh/other-agents.md)
1. **Do not fetch remote app configuration automatically:** `google-services.json`,
   `GoogleService-Info.plist`, and web SDK config retrieval require a specific
   user-authorized project/app. Never save secrets or private keys in the repo.

# References

- **Initialize Firebase:** See
  [references/firebase-service-init.md](references/firebase-service-init.md)
  when you need to initialize new Firebase services using the CLI.
- **Exploring Commands:** See
  [references/firebase-cli-guide.md](references/firebase-cli-guide.md) to
  discover and understand CLI functionality.
- **SDK Setup:** For detailed guides on adding Firebase to your app:
  - **Web**: See [references/web_setup.md](references/web_setup.md)
  - **Android**: See [references/android_setup.md](references/android_setup.md)
  - **iOS**: See [references/ios_setup.md](references/ios_setup.md)

# Common Issues

- **Missing live project configuration:** Continue with the `demo-tankos` local
  emulator setup. Do not create or select a live project on the user's behalf.

- **Genkit:** If using Genkit, install the skills:

  ```bash
  npx skills add genkit-ai/skills
  ```
