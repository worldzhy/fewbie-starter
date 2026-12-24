/**
 * Host extension point for the framework-owned root layout (ADR-056 D5).
 *
 * The layout already mounts ThemeProvider, ConfirmProvider,
 * NavigationProgressProvider, TooltipProvider and QueryProvider; add only what
 * your host needs. Two things belong here rather than in a copy of the layout
 * (devbie ADR-080):
 * - `ApiErrorMessageProvider` around `children`, with a `mapError` that turns a
 *   failed request into localized copy. The framework mounts the only error
 *   subscriber; a second one makes every failure show up twice.
 * - Invalidation outside React goes through `getQueryClient()` from
 *   `@/fewbie/framework/providers/query-provider`; never create another
 *   QueryClient, or the two caches drift apart.
 */
export function HostProviders({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
