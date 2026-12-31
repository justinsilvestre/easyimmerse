import { accountFeature } from "../account/updateAccount.ts";
import { ankiCommands } from "../anki/ankiCommands.ts";
import { desktopServerFeature } from "../desktopServer/updateDesktopServer.ts";
import { dictionaryImportFeature } from "../dictionaryImport/dictionaryImportFeature.ts";
import { flashcardCommands } from "../flashcards/flashcardCommands.ts";
import { mediaImportsFeature } from "../mediaImports/mediaImportsFeature.ts";
import { noticesFeature } from "../notices/updateNotices.ts";
import { operationsFeature } from "../operations/operations.ts";
import { trackOperations } from "../operations/trackOperations.ts";
import { pairingFeature } from "../pairing/updatePairing.ts";
import { platformCommands } from "../platform/platformCommands.ts";
import { preferencesFeature } from "../preferences/updatePreferences.ts";
import { projectFilesFeature } from "../projectFiles/projectFilesFeature.ts";
import { recoveryEffects } from "../recovery/recoveryEffects.ts";
import { recoveryFeature } from "../recovery/updateRecovery.ts";
import { reviewCommands } from "../review/reviewCommands.ts";
import { routeHistoryFeature } from "../route/routeHistory.ts";
import { routeFeature } from "../route/updateRoute.ts";
import { screenCommands } from "../screen/screenCommands.ts";
import { screenFeature } from "../screen/updateScreen.ts";
import type { ServerCacheSlice } from "../server/cacheEntry.ts";
import { emptyServerCache } from "../server/serverCacheWith.ts";
import { serverFeature } from "../server/serverState.ts";
import { storedPlacesFeature } from "../storedPlaces/updateStoredPlaces.ts";
import { syncFeature } from "../sync/updateSync.ts";
import type { AppAction } from "./appAction.ts";
import type { AppState } from "./appState.ts";
import { closeGuardEffects } from "./closeGuard.ts";
import type { Effect, PerformedEffect } from "./effect.ts";
import type { Feature, ReadableState } from "./feature.ts";
import { updated } from "./updated.ts";

/** Computes the next state and the effects to perform in response to an action, given whatever else the update reads. */
export type UpdateFunction<S, A, E, Reads extends unknown[] = []> = (
  state: S,
  action: A,
  ...reads: Reads
) => Update<S, E>;

export type Update<S, E> = readonly [S, readonly E[]];

type FeatureTable = {
  [K in keyof AppState]: Feature<AppState[K], keyof ReadableState>;
};

const features = {
  route: routeFeature,
  routeHistory: routeHistoryFeature,
  screen: screenFeature,
  server: serverFeature,
  preferences: preferencesFeature,
  storedPlaces: storedPlacesFeature,
  recovery: recoveryFeature,
  notices: noticesFeature,
  operations: operationsFeature,
  dictionaryImport: dictionaryImportFeature,
  mediaImports: mediaImportsFeature,
  account: accountFeature,
  pairing: pairingFeature,
  desktopServer: desktopServerFeature,
  sync: syncFeature,
  projectFiles: projectFilesFeature,
} satisfies FeatureTable;

const featureNames = Object.keys(features) as (keyof AppState)[];

/** The app state when the app starts: each feature's initial slice. */
export const initialAppState = Object.fromEntries(
  featureNames.map((name) => [name, features[name].initialState]),
) as AppState;

/**
 * Lets every feature update its own slice, each seeing the state and the server cache before the action, and gathers their effects in the order of the feature table.
 * The state keeps its reference when no slice changes.
 * Beside the features, the root update takes three fixed steps: it adds the platform, screen, flashcard and Anki commands, which change no state;
 * it passes every effect through `trackOperations`, which turns the jobs watched into status requests and timers,
 * records the requests sent, and holds back those that must wait; it guards the app's closing whenever unsaved work
 * begins, and stops once none is left, as `closeGuardEffects` describes; it keeps the flashcard saves at risk on the device, as `recoveryEffects` describes;
 * and it puts the history's effects last, as `isNavigation` describes.
 */
export const update: UpdateFunction<
  AppState,
  AppAction,
  PerformedEffect,
  [backend?: ServerCacheSlice]
> = (state, action, backend = emptyServerCache) => {
  // One object per action, holding references to the slices rather than copies of them.
  const readable: ReadableState = { ...state, backend };
  let next = state;
  const effects: Effect[] = [];
  for (const name of featureNames) {
    const [slice, sliceEffects] = updateSlice(name, readable, action);
    if (slice !== state[name]) next = { ...next, [name]: slice };
    effects.push(...sliceEffects);
  }
  effects.push(...platformCommands(action));
  effects.push(...screenCommands(action, readable));
  effects.push(...flashcardCommands(action, state));
  effects.push(...ankiCommands(action, readable));
  effects.push(...reviewCommands(action));
  const [operations, performed] = trackOperations(next.operations, effects);
  const tracked =
    operations === next.operations ? next : { ...next, operations };
  return updated(
    tracked,
    ...performed.filter((effect) => !isNavigation(effect)),
    ...closeGuardEffects(state, tracked),
    ...recoveryEffects(state, tracked),
    ...performed.filter(isNavigation),
  );
};

/**
 * Tells whether an effect writes or moves through the history. Such effects run after the action's others,
 * since the history reports the new location at once, and the update of that report must follow everything the action asked for.
 */
function isNavigation(effect: PerformedEffect): boolean {
  return (
    effect.type === "writeLocation" ||
    effect.type === "returnToPreviousLocation"
  );
}

function updateSlice<K extends keyof AppState>(
  name: K,
  state: ReadableState,
  action: AppAction,
): Update<AppState[K], Effect> {
  const feature: Feature<AppState[K], keyof ReadableState> = (
    features as FeatureTable
  )[name];
  return feature.update(state[name], action, state);
}
