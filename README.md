# tanstack-ai-chatbot

A full‑stack **AI operations dashboard** built with **TanStack Start**, **TanStack AI**, and **Tailwind CSS**.  
Instead of clicking around a CRUD admin UI, you talk to a chatbot that can inspect and modify demo data (posts, comments, todos, profile, and a counter) via natural language.

## Overview

**tanstack-ai-chatbot** demonstrates how to build a production-ready AI-powered chatbot that can interact with your data through natural language. The assistant uses tool calling to perform CRUD operations on a json-server backend, making it easy to manage data without traditional forms or buttons.

### Project idea & use cases

The goal of this project is to show **how to wire a modern LLM agent into a real web app**:

- Use it as a reference for building **“AI over your data”** experiences with tool calls.
- Prototype AI‑driven **internal dashboards** where users ask for reports or updates in chat instead of using forms.
- Demonstrate a **clean separation** between UI, AI orchestration, and data layer (json‑server in this demo, but easily swappable).

### Full feature list

- **Conversational interface**
  - Streaming AI chat using `@tanstack/ai` and `@tanstack/ai-react` (Anthropic Haiku model).
  - Inline formatting for **markdown‑style text**, including headings, bold, lists, tables, and code blocks.
  - Typing indicator and smooth auto‑scrolling chat experience.

- **Data tools backed by json‑server**
  - **Posts**
    - List all posts or search by query.
    - Create new posts with title and optional view count.
    - Edit existing posts (title, views) or delete posts.
  - **Comments**
    - List comments (optionally filtered by `postId`).
    - Add, edit, and delete comments associated with posts.
  - **Todos**
    - List todos, add new ones, toggle completion, and update titles.
  - **Profile**
    - Read and update the profile data (e.g. name) stored in `db.json`.
  - **Counter**
    - Set a numeric counter value via a tool call.
    - Persist the counter in `localStorage` and optionally reload the page.

- **Client experience**
  - Chat history is **persisted in `localStorage`** so conversations survive page reloads.
  - Only meaningful assistant content is rendered (tool‑only messages and empty fragments are filtered out).
  - Responsive layout with a header showing connection status to the json‑server demo API.

- **Backend / orchestration**
  - Single `/api/chat` route that:
    - Validates and cleans incoming messages.
    - Attaches a detailed system prompt explaining formatting and data‑accuracy rules.
    - Registers all tools and passes them to `chat(...)` with the Anthropic adapter.
    - Streams results back over **Server‑Sent Events (SSE)**.

- **Tool definitions (json-server integration)**
  - Posts tools: `list_posts`, `add_post`, `edit_post`, `delete_post`
  - Comments tools: `list_comments`, `add_comment`, `edit_comment`, `delete_comment`
  - Todos tools: `list_todos`, `add_todo`, `edit_todo`, `delete_todo`
  - Profile tools: `get_profile`, `update_profile`
  - Counter tool: `set_count` (mapped on the client to update the browser counter)

- **Developer experience**
  - File‑based routing via `@tanstack/react-router` and TanStack Start.
  - Local demo API with `json-server` using `db.json` for easy, inspectable data.
  - Tailwind CSS v4 with a customizable design system in `styles.css`.
  - Optional Shadcn UI integration for quickly adding high‑quality components.

---

## Prerequisites

- **Node.js** 18+  
- **npm** (comes with Node)
- An **Anthropic API key**

You can get an API key from the Anthropic console and set it as an environment variable (see below).

---

## Getting started

Install dependencies:

```bash
npm install
```

Create a `.env` file in the project root and add your Anthropic key:

```bash
ANTHROPIC_API_KEY=sk-ant-...
```

> The API route at `src/routes/api/chat.ts` reads `process.env.ANTHROPIC_API_KEY`. If it is missing, the API will return a 500 error explaining that the key is not configured.

---

## Running the app

In one terminal, start the **demo JSON API**:

```bash
npm run json-server
```

This runs `json-server` on `http://localhost:4000` using `db.json` (posts, comments, todos, profile).

In another terminal, start the **chatbot web app**:

```bash
npm run dev
```

Then open `http://localhost:3000` in your browser.

The root route (`/`) renders the `Chat` component from `src/components/chat.tsx`, which connects to the `/api/chat` endpoint and streams responses using server‑sent events.

---

## How the chatbot works

- **Frontend**
  - `src/components/chat.tsx` uses `useChat` from `@tanstack/ai-react` to send/receive messages over SSE from `/api/chat`.
  - Chat messages are **persisted in `localStorage`** so history survives page reloads.
  - A client‑side tool (`updateCounterTool`) syncs a `counter` value to `localStorage` and can optionally reload the page.

- **Backend**
  - `src/routes/api/chat.ts` defines the `/api/chat` POST handler.
  - It uses `chat` from `@tanstack/ai` with the `anthropicText('claude-haiku-4-5')` adapter.
  - A set of **tools** (posts, comments, todos, profile, counter) call the `json-server` API at `http://localhost:4000` and return structured data back to the model.
  - Responses are streamed back to the browser using `toServerSentEventsResponse`.

If the Anthropic key is missing, the route returns a JSON error so you can see what went wrong in the network tab.

---

## Screenshots

Here's how the chatbot works in action:

### Getting Started

The chatbot greets you with an introduction and explains its capabilities:

![Chat Introduction](screenshots/chat-intro.png)

*The assistant introduces itself and lists all available tools for managing posts, comments, todos, profile, and counter.*

---

### Viewing Data

Ask the assistant to show your data, and it will fetch and display it in clean, formatted tables:

![View Posts](screenshots/view-posts.png)

*Example: "show me all the posts" - The assistant retrieves all posts from the database and displays them in a markdown table.*

![View Posts and Todos](screenshots/view-posts-todos.png)

*Example: "show me all the post and todos" - The assistant can fetch multiple resources at once and present them in separate tables.*

---

### Creating and Managing Data

The chatbot can create, update, and delete data through natural language commands:

![Create Data](screenshots/create-data.png)

*Example: "add a new todo and post in the database and finally show me the updated list" - The assistant creates new records and then displays the updated lists with all items.*

---

### Key Features Demonstrated

- **Natural Language Interface**: Simply describe what you want in plain English
- **Automatic Tool Calls**: The assistant intelligently calls the appropriate json-server tools
- **Formatted Output**: Results are displayed in clean markdown tables
- **Multi-step Operations**: The assistant can perform multiple actions in a single request
- **Real-time Updates**: See your data changes immediately after operations

You can interact with the chatbot using natural language to manage all your demo data - no forms or buttons needed!

---

## Available scripts

```bash
npm run dev         # Start Vite/TanStack Start dev server (http://localhost:3000)
npm run build       # Build client, SSR, and Nitro server bundles
npm run preview     # Preview the production build
npm run json-server # Start json-server on http://localhost:4000 using db.json

npm run lint        # Run ESLint
npm run format      # Run Prettier
npm run check       # Format + fix lint issues (prettier --write . && eslint --fix)
```

> Note: some starter testing scripts may exist but testing libraries have been removed from dependencies as part of cleanup.

---

## Styling

The app uses **Tailwind CSS v4** via the official `@tailwindcss/vite` plugin.

- Base styles and theme tokens are defined in `src/styles.css`.
- The root route (`src/routes/__root.tsx`) wires in the CSS via `<HeadContent />`.

You can extend the design system by tweaking the CSS variables and `@theme inline` block in `styles.css`.

---

## Using Shadcn UI

This project is compatible with [shadcn/ui](https://ui.shadcn.com/).  
To add new components, always use the latest Shadcn CLI:

```bash
pnpm dlx shadcn@latest add button
```

You can then integrate those components into the chat UI or additional routes.

---

## Routing

Routing is handled by **TanStack Router** with file‑based routes:

- Root layout: `src/routes/__root.tsx`
- Home/chat route: `src/routes/index.tsx`
- Chat API route: `src/routes/api/chat.ts`

The route tree is generated into `src/routeTree.gen.ts` and used by `src/router.tsx`.

For more advanced routing patterns, see the [TanStack Router docs](https://tanstack.com/router).

---

## Notes & customization

- You can adjust the system prompt and behavior rules in `src/routes/api/chat.ts` to change how the assistant talks and how it uses tools.
- To add new tools (e.g. another resource in `db.json`), define a new `toolDefinition` in `chat.ts` and include it in the `tools` array passed to `chat(...)`.
- To reset the chat, clear `localStorage` keys `chatMessages` and `counter` in your browser.

This README reflects the current, cleaned‑up chatbot setup so you can onboard quickly and safely extend the project. 
