import type { Action } from "redux";
import type { AccountAction } from "../account/accountActions.ts";
import { accountActions } from "../account/accountActions.ts";
import type { AnkiAction } from "../anki/ankiActions.ts";
import { ankiActions } from "../anki/ankiActions.ts";
import type { DesktopServerAction } from "../desktopServer/desktopServerActions.ts";
import { desktopServerActions } from "../desktopServer/desktopServerActions.ts";
import type { FlashcardAction } from "../flashcards/flashcardActions.ts";
import { flashcardActions } from "../flashcards/flashcardActions.ts";
import type { NoticesAction } from "../notices/noticesActions.ts";
import { noticesActions } from "../notices/noticesActions.ts";
import type { OperationsAction } from "../operations/operationsActions.ts";
import { operationsActions } from "../operations/operationsActions.ts";
import type { PairingAction } from "../pairing/pairingActions.ts";
import { pairingActions } from "../pairing/pairingActions.ts";
import type { PlatformAction } from "../platform/platformActions.ts";
import { platformActions } from "../platform/platformActions.ts";
import type { PreferencesAction } from "../preferences/preferencesActions.ts";
import { preferencesActions } from "../preferences/preferencesActions.ts";
import type { ProjectFilesAction } from "../projectFiles/projectFilesActions.ts";
import { projectFilesActions } from "../projectFiles/projectFilesActions.ts";
import type { RecoveryAction } from "../recovery/recoveryActions.ts";
import { recoveryActions } from "../recovery/recoveryActions.ts";
import type { ReviewAction } from "../review/reviewActions.ts";
import { reviewActions } from "../review/reviewActions.ts";
import type { RouteAction } from "../route/routeActions.ts";
import { routeActions } from "../route/routeActions.ts";
import type { LibraryBrowseAction } from "../screen/libraryBrowse/libraryBrowseActions.ts";
import { libraryBrowseActions } from "../screen/libraryBrowse/libraryBrowseActions.ts";
import type { LibraryEditAction } from "../screen/libraryEdit/libraryEditActions.ts";
import { libraryEditActions } from "../screen/libraryEdit/libraryEditActions.ts";
import type { LookupAction } from "../screen/lookup/lookupActions.ts";
import { lookupActions } from "../screen/lookup/lookupActions.ts";
import type { ReaderScreenAction } from "../screen/readerScreen/readerScreenActions.ts";
import { readerScreenActions } from "../screen/readerScreen/readerScreenActions.ts";
import type { ScreenAction } from "../screen/screenActions.ts";
import { screenActions } from "../screen/screenActions.ts";
import type { SettingsAction } from "../screen/settingsActions.ts";
import { settingsActions } from "../screen/settingsActions.ts";
import type { ServerAction } from "../server/serverActions.ts";
import { serverActions } from "../server/serverActions.ts";
import type { StoredPlacesAction } from "../storedPlaces/storedPlacesActions.ts";
import { storedPlacesActions } from "../storedPlaces/storedPlacesActions.ts";
import type { SyncAction } from "../sync/syncActions.ts";
import { syncActions } from "../sync/syncActions.ts";
import type { StartupAction } from "./startupActions.ts";
import { startupActions } from "./startupActions.ts";

const featureActionCreators = [
  startupActions,
  routeActions,
  screenActions,
  settingsActions,
  lookupActions,
  libraryBrowseActions,
  libraryEditActions,
  readerScreenActions,
  preferencesActions,
  storedPlacesActions,
  recoveryActions,
  flashcardActions,
  platformActions,
  serverActions,
  noticesActions,
  operationsActions,
  ankiActions,
  accountActions,
  reviewActions,
  pairingActions,
  desktopServerActions,
  syncActions,
  projectFilesActions,
] as const;

/** The action creators of each feature. A type-level test checks that no two declare the same action type. */
export type FeatureActionCreators = typeof featureActionCreators;

type Merged<T extends readonly object[]> = T extends readonly [
  infer Head,
  ...infer Rest extends readonly object[],
]
  ? Head & Merged<Rest>
  : unknown;

/** Every feature's action creators, in one object. */
export const actions = Object.assign(
  {},
  ...featureActionCreators,
) as Merged<FeatureActionCreators>;

/** Any action of the app's own, from any feature. */
export type AppAction =
  | StartupAction
  | RouteAction
  | ScreenAction
  | SettingsAction
  | LookupAction
  | LibraryBrowseAction
  | LibraryEditAction
  | ReaderScreenAction
  | PreferencesAction
  | StoredPlacesAction
  | RecoveryAction
  | FlashcardAction
  | PlatformAction
  | ServerAction
  | NoticesAction
  | OperationsAction
  | AnkiAction
  | AccountAction
  | ReviewAction
  | PairingAction
  | DesktopServerAction
  | SyncAction
  | ProjectFilesAction;

/** Tells whether a Redux action is one of the app's own, as opposed to one from Redux itself or from another slice. */
export function isAppAction(action: Action): action is AppAction {
  return Object.hasOwn(actions, action.type);
}
