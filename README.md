# Time Killer (unofficial)

A tiny game inside the reply box on claude.ai while a response is being written.
Not made or endorsed by Anthropic.

![Time Killer preview](docs/preview.gif)

## Install
1. Download `time-killer.zip` from the [latest release](../../releases/latest) and unzip it somewhere you will keep it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Reload your claude.ai tab.

To update, replace the files, click reload on `chrome://extensions`, then reload the tab.

## Play
Send a message and leave the box empty. After 3 seconds the box grows.

- **Runner:** Space or click jumps; hold longer to jump higher.
- **Glider:** hold to fly, collect coins, avoid zappers.
- Typing closes the game. The speaker mutes it; ✕ closes it for the current reply.

## Privacy
No extension permissions and no network requests. It runs only on claude.ai, checks whether a
response is being written and whether the reply box is empty, and keeps best scores and
settings in your browser.

## Develop
```sh
npm install
npm test && npm run typecheck
npm run zip   # builds extension/ and time-killer.zip
```
Then load the `extension/` folder unpacked. If claude.ai changes its page, the selectors are at
the top of `src/content.ts`.

## Idea
Inspired by Chrome's offline dinosaur game and Jetpack Joyride's pacing. Also a
[Tactile block](https://tactile-beta.vercel.app/blocks/time-killer). MIT licensed.
