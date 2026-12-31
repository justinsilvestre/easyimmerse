import {
  useListProjectsQuery,
  useListReviewCountsQuery,
} from "@easyimmerse/backend";
import { actions, selectIsImportingProject } from "@easyimmerse/state";
import { ConnectedEncoderNotice } from "../conversion/ConnectedEncoderNotice.tsx";
import { useAppDispatch } from "../hooks/useAppDispatch.ts";
import { useAppSelector } from "../hooks/useAppSelector.ts";
import { useNavigate } from "../hooks/useNavigate.ts";
import { HomeView, type ProjectListStatus } from "../projects/HomeView.tsx";
import { isOfflineError } from "./isOfflineError.ts";

/**
 * The home screen with the projects the server lists, most recently opened first.
 * On the desktop app, it tells the person once when no video encoder works.
 */
export function HomeScreen({
  onOpenProject,
  onReviewProject,
  onCreateProject,
  onContinueOffline,
}: {
  onOpenProject: (projectId: string) => void;
  onReviewProject: (projectId: string) => void;
  onCreateProject: () => void;
  onContinueOffline: () => void;
}) {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const isImportingFile = useAppSelector(selectIsImportingProject);
  const openDictionaries = () => navigate({ type: "openDictionaries" });
  const { data, isLoading, error } = useListProjectsQuery();
  // Counted afresh on each visit, since what is due depends on the time of day.
  const reviewCounts = useListReviewCountsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  }).data?.projects;
  return (
    <>
      <HomeView
        status={statusOf(isLoading, error)}
        projects={data?.projects ?? []}
        reviewCounts={reviewCounts ?? []}
        isImportingFile={isImportingFile}
        onOpenProject={onOpenProject}
        onReviewProject={onReviewProject}
        onCreateProject={onCreateProject}
        onImportFile={() => dispatch(actions.projectImportRequested())}
        onContinueOffline={onContinueOffline}
        onOpenDictionaries={openDictionaries}
      />
      <ConnectedEncoderNotice />
    </>
  );
}

function statusOf(isLoading: boolean, error: unknown): ProjectListStatus {
  if (isLoading) return "loading";
  if (isOfflineError(error)) return "offline";
  if (error) return "failed";
  return "ready";
}
