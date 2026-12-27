# Save to Meal Planner

The toolbar action reads the structured recipe from the active tab when clicked. Chrome opens **Review recipe** in its side panel. Safari opens the same form in a drawer on the recipe page. Both show the destination household before saving. Chrome checks the account when first installed. Safari uses an existing Meal Planner tab in the same window when available, and opens sign-in only when requested.

## Try it locally

From `apps/web`, run `npm start` and `npm run build:extension`. The unpacked extension is in `dist/recipe-extension/local` and connects to `http://localhost:4300`.

- **Chrome** — Open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and select the `local` folder. Open the local Meal Planner website in the same Chrome profile to sign in if needed. Pin **Save to Meal Planner (local)** and click it while viewing a recipe page. The local build expects Meal Planner’s development Supabase project.
- **Safari on Mac** — Run `npm run build:extension -- local safari` and load `dist/recipe-extension/local-safari` using Safari’s temporary extension loader. Grant access to Meal Planner if Safari asks. Open a recipe on its original page and click the toolbar button to review and save in the drawer. [Apple’s local testing instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

## Package for release

| Command | Meal Planner environment |
| --- | --- |
| `npm run build:extension -- local` | Local app |
| `npm run build:extension -- dev` | Hosted development |
| `npm run build:extension -- production` | Production |

Each output connects to one environment. Deploy the matching web app and `import-recipe` function before distributing its extension. For the Chrome Web Store, zip the Chrome `production` build with `manifest.json` at the archive root. Build Safari with `npm run build:extension -- production safari` and package `production-safari` into a signed containing app. [Apple’s packaging instructions](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
