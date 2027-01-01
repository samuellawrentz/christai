# Talk to Jesus

[Try Talk to Jesus](https://app.talktojesustoday.com/chats/new/jesus) · [Website](https://talktojesustoday.com/) · [Privacy](https://talktojesustoday.com/privacy/)

Talk to Jesus is a free, open-source web app for exploring the Bible through AI conversations. Try two messages without signing in. Start with “What did Jesus teach about worrying about tomorrow?” and ask for the passage in context.

The replies are AI-generated and can be wrong. Check the references in your Bible. The app cannot speak for God or replace prayer or pastoral care.

## Project structure

| Package | Purpose | Live site |
| --- | --- | --- |
| [Website](./packages/website) | Astro site and articles | [talktojesustoday.com](https://talktojesustoday.com/) |
| [App](./packages/app) | React chat interface and Supabase sign-in | [app.talktojesustoday.com](https://app.talktojesustoday.com/) |
| [API](./packages/api) | Chat and Bible passage lookup | [api.talktojesustoday.com](https://api.talktojesustoday.com/) |

## 🚀 Quick Start

### Install Dependencies
```bash
bun install
```

### Development
```bash
# Run all services
bun run dev

# Run individually
bun run dev:website
bun run dev:app
bun run dev:api      # http://localhost:3001
```

### Build
```bash
# Build all
bun run build

# Build individually
bun run build:website
bun run build:app
```

## 🛠️ Development

### Code Quality
```bash
# Lint
bun run lint

# Format
bun run format

# Type check
bun run typecheck
```

### Pre-commit Hooks
Husky + lint-staged automatically format and lint staged files before commit.

## 🔧 Environment Variables

### Website
```env
VITE_API_URL=https://api.talktojesustoday.com
```

### App
```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_API_URL=https://api.talktojesustoday.com
```

### API
```env
PORT=3001
```

## 📚 Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS 4
- **Backend**: Bun
- **Database**: Supabase (PostgreSQL)
- **Auth**: Supabase Auth
- **Hosting**: Cloudflare Workers
- **CI/CD**: GitHub Actions
- **Package Manager**: Bun

## 🤝 Contributing

1. Create a feature branch
2. Make changes
3. Run `bun run lint` and `bun run typecheck`
4. Submit a pull request

## 📄 License

[MIT License](./LICENSE) © 2025 Samuel Lawrentz
