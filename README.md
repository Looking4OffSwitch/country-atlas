# Country Atlas

Country Atlas is a geography course for finding and naming 195 countries on a world map. Lessons show country names in place. Quizzes hide the labels until practice feedback. Spaced review and the one-week retention check are available from the progress page.

A country qualifies for a retention check seven calendar days after its last graded practice once the learner has answered both prompt types correctly. The check asks for the name before showing the name as a cue for locating the country. Both answers must be correct on the first attempt, and feedback is held until the check is complete. A later practice miss clears the retained status.

## Run locally

Use Node.js 24 or later. The app uses built-in Node and SQLite modules.

```sh
./run.sh
```

Open [localhost:8780](http://localhost:8780). SQLite data defaults to the ignored `data/` directory. Set `DATA_DIR` to use a different directory.

## Accounts and progress

Guest progress stays in the current browser. Creating an account lets a learner copy their existing guest progress from the same site and sync across devices. The Account page lets signed-in learners reset their own saved progress after confirmation.

## Deploy on Coolify

Create a public repository application with the Docker Compose build pack and `/compose.yaml`. Configure an HTTPS domain for service `atlas` on container port 3000. The Compose definition mounts a named volume at `/app/data`, which holds both the accounts and progress database. Keep that volume across deployments and include it in backups. The Dockerfile uses HTTPS-only session cookies in production, and `/health` is available for health checks.

Map data comes from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). The DM Sans font license is included in the assets.

## Map readability

Use solid label backgrounds and check the foreground against the label surface at a minimum contrast ratio of 4.5:1. Keep country names as scalable text and retain the lesson’s country list as a second way to read and select them. When changing map styles, check a dense region on desktop and mobile, browser zoom at 200%, and dark and forced colors. Verify that practice feedback reveals the answer and recall prompts stay unlabeled. See [WCAG guidance on minimum contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [text resizing](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html).

## Site usability checks

- Verify the dashboard, curriculum, progress, both quiz modes, results, and account forms at a 320-pixel viewport and with 200% text sizing. Use the theme tokens so text, inputs, and feedback work with the device’s light or dark setting.
- Use 44-pixel touch targets for navigation, primary actions, and map controls. Check keyboard order from the quiz prompt through the map and answer, and keep focused controls visible. Confirm that swiping the map on touch scrolls the page until the learner turns on **Pan map**.
