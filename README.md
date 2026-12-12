# Warrior Training

[Open Warrior Training](https://dweissenborn.github.io/warrior-training/)

Warrior Training is a mobile-first workout tracker for home strength training. Start a circuit or straight-set workout, customize a template, or build a workout from the exercise library. Log actual reps or seconds and resistance, run rest timers, and compare your most recent sets for the same exercise.

## Install on your phone

- **iPhone.** Open the app in Safari. Tap **Share**, select **Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**.
- **Android.** In Chrome, open the menu and choose **Install and create shortcut** → **Install**. Some versions show **Install app** or **Add to Home screen**.

Open the installed icon while online and wait for **Offline ready** before training without a connection.

## Workouts

The original eight-station Warrior Circuit starts with three rounds at 90 seconds of rest between rounds. The six other presets group the strength, power, and accessory movements from the training notes. Use **Customize** to change the prescription or make a saved copy. Circuit mode cycles through each exercise once per round. Straight-set mode completes an exercise's sets before moving on.

## Your data

IndexedDB stores workout history, custom plans and exercises, the active session, and the rest timer on the device. The app has no account, analytics, or server-side workout storage. The public GitHub Pages site serves the static files. Timer deadlines survive a reload and use elapsed time while the app is backgrounded.

While an edit is saving to IndexedDB, a temporary local storage entry keeps the unfinished set recoverable if the browser closes. The app removes that entry after the write completes.

In **Settings**, export a JSON backup before clearing site data or changing devices. Open the installed app on the new device and import the backup there. Merge keeps current entries when IDs conflict. Replace restores exactly what the backup contains.

## Development

Use Node.js 24.

~~~sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run preview
~~~

The production build includes a versioned service worker. GitHub Actions tests the app at the Pages project path, deploys the static build, and smoke-tests the published commit, manifest, and service worker.
