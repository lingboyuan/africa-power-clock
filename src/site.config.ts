/**
 * Everything personal or deployment-specific lives here.
 * A link whose URL is null is left off the site. Nothing is guessed.
 */
export const site = {
  name: 'Africa Power Clock',
  author: 'Brendon Mahere',

  /** Found automatically from the git remote or GitHub Actions. Set a string to override. */
  repositoryUrl: (import.meta.env.VITE_REPO_URL || null) as string | null,

  /** Your public profile, for example 'https://www.linkedin.com/in/your-name'. */
  linkedInUrl: null as string | null,
} as const;

export const links = {
  issues: site.repositoryUrl ? `${site.repositoryUrl}/issues/new` : null,
  methodologyDoc: site.repositoryUrl ? `${site.repositoryUrl}/blob/main/METHODOLOGY.md` : null,
  backtestDoc: site.repositoryUrl ? `${site.repositoryUrl}/blob/main/docs/BACKTEST.md` : null,
  sourcesDoc: site.repositoryUrl ? `${site.repositoryUrl}/blob/main/DATA_SOURCES.md` : null,
};

/** Address of a file in public/, correct under any base path. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;
