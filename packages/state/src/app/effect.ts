import type { AccountEffect } from "../account/accountEffect.ts";
import type { DesktopServerEffect } from "../desktopServer/desktopServerEffect.ts";
import type { FlashcardsEffect } from "../flashcards/flashcardsEffect.ts";
import type { FailedRequestsEffect } from "../operations/failedRequests.ts";
import type { FreeIdRequestEffect } from "../operations/freeIdRequests.ts";
import type { JobsEffect } from "../operations/jobsEffect.ts";
import type { PairingEffect } from "../pairing/pairingEffect.ts";
import type { PlatformEffect } from "../platform/platformCommands.ts";
import type { PreferencesEffect } from "../preferences/preferencesEffect.ts";
import type { ProjectFilesEffect } from "../projectFiles/projectFilesEffect.ts";
import type { RecoveryEffect } from "../recovery/recoveryEffects.ts";
import type { RouteEffect } from "../route/routeEffect.ts";
import type { ScreenEffect } from "../screen/screenEffect.ts";
import type { ServerEffect } from "../server/serverEffect.ts";
import type { StoredPlacesEffect } from "../storedPlaces/storedPlacesEffect.ts";
import type { TimerEffect } from "../timers/timerEffect.ts";
import type { DispatchEffect } from "./dispatchEffect.ts";

/** A description of a side effect to perform. Effects are plain data and contain no code. */
export type Effect =
  | RouteEffect
  | ScreenEffect
  | PreferencesEffect
  | StoredPlacesEffect
  | RecoveryEffect
  | FlashcardsEffect
  | PlatformEffect
  | TimerEffect
  | ServerEffect
  | JobsEffect
  | DispatchEffect
  | FailedRequestsEffect
  | FreeIdRequestEffect
  | AccountEffect
  | PairingEffect
  | DesktopServerEffect
  | ProjectFilesEffect;

/** An effect that the middleware performs: every effect except those the root update translates into others. */
export type PerformedEffect = Exclude<
  Effect,
  JobsEffect | FailedRequestsEffect | FreeIdRequestEffect
>;
