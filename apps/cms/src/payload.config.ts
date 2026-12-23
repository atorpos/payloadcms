import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { sharpTransformer } from '@payloadcms/transformer-sharp'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { ChatMessages } from './collections/ChatMessages'
import { ensureChatRetentionIndexes } from './collections/chatRetention'
import { ChatReports } from './collections/ChatReports'
import { ChatSessions } from './collections/ChatSessions'
import { Clients } from './collections/Clients'
import { Companies } from './collections/Companies'
import { EventExhibitors } from './collections/EventExhibitors'
import { Events } from './collections/Events'
import { HockeyFantasyLeagues } from './collections/HockeyFantasyLeagues'
import { HockeyFantasyTeams } from './collections/HockeyFantasyTeams'
import { HockeyMembers } from './collections/HockeyMembers'
import { HockeyPushNotifications } from './collections/HockeyPushNotifications'
import { HockeyTradeArticles } from './collections/HockeyTradeArticles'
import { MarketMaterials } from './collections/MarketMaterials'
import { MarketPrices } from './collections/MarketPrices'
import { OfferCodes } from './collections/OfferCodes'
import { Organizations } from './collections/Organizations'
import { PushNotifications } from './collections/PushNotifications'
import { seedMarketMaterials } from './collections/marketSeed'
import { Media, mediaVariants } from './collections/Media'
import { Pages } from './collections/Pages'
import { Posts } from './collections/Posts'
import { Profiles } from './collections/Profiles'
import { Users } from './collections/Users'
import { edmCollections, edmEndpoints, edmGlobals, edmJobs } from './edm'
import { smtpAdapter } from './email/smtp'
import {
  appAccountDeleteEndpoint,
  appChatMessagesEndpoint,
  appChatSessionSummaryEndpoint,
  appChatSessionsToSummarizeEndpoint,
} from './endpoints/appChat'
import {
  appClientByAccountEndpoint,
  appClientsEndpoint,
  appClientUpdateEndpoint,
} from './endpoints/appClients'
import {
  appCompaniesEndpoint,
  appCompanyEndpoint,
  appCompanyEventsEndpoint,
  appEventExhibitorsEndpoint,
} from './endpoints/appCompanies'
import {
  appEventDiscoveryEndpoint,
  appEventDiscoverySaveEndpoint,
} from './endpoints/appEventDiscovery'
import {
  appExhibitorDiscoveryClaimEndpoint,
  appExhibitorDiscoveryCompaniesEndpoint,
  appExhibitorDiscoveryEnrichmentEndpoint,
  appExhibitorDiscoveryEventsEndpoint,
  appExhibitorDiscoverySaveEndpoint,
  appExhibitorDiscoveryStatusEndpoint,
} from './endpoints/appExhibitorDiscovery'
import {
  appChatReportAppliedEndpoint,
  appChatReportsDecidedEndpoint,
  appChatReportsEndpoint,
} from './endpoints/appChatReports'
import { appEventsEndpoint } from './endpoints/appEvents'
import { appMarketEndpoint, appMarketPricesEndpoint } from './endpoints/appMarket'
import {
  appMarketNewsArticleEndpoint,
  appMarketNewsListEndpoint,
  appMarketNewsSaveEndpoint,
  appMarketNewsWeekEndpoint,
} from './endpoints/appMarketNews'
import {
  appOrganizationEventDeleteEndpoint,
  appOrganizationEventSaveEndpoint,
  appOrganizationListingEndpoint,
  appOrganizationVerificationEndpoint,
  appVerifiedOrganizationsEndpoint,
} from './endpoints/appOrganizationListing'
import {
  appOrganizationProductAddEndpoint,
  appOrganizationProductDeleteEndpoint,
  appOrganizationProductPhotoEndpoint,
  appOrganizationProductSaveEndpoint,
  appOrganizationProductsEndpoint,
} from './endpoints/appOrganizationProducts'
import {
  appOrganizationDeleteEndpoint,
  appOrganizationSaveEndpoint,
} from './endpoints/appOrganizations'
import { appProductsEndpoint } from './endpoints/appProducts'
import {
  appPushNotificationResultEndpoint,
  appPushNotificationsDueEndpoint,
  appPushNotificationStartEndpoint,
} from './endpoints/appPushNotifications'
import { healthEndpoint } from './endpoints/health'
import {
  hockeyAccountPasskeyDeleteEndpoint,
  hockeyAccountPasswordResetEndpoint,
  hockeyAccountSaveEndpoint,
  hockeyAccountSignOutEndpoint,
} from './endpoints/hockeyAccounts'
import {
  hockeyFantasyLeagueDeleteEndpoint,
  hockeyFantasyLeagueEndpoint,
  hockeyFantasyLeagueSaveEndpoint,
} from './endpoints/hockeyFantasyLeague'
import {
  hockeyFantasyLeaguesEndpoint,
  hockeyFantasyPointsAddEndpoint,
} from './endpoints/hockeyFantasyPoints'
import {
  hockeyFantasyTeamCreateEndpoint,
  hockeyFantasyTeamDeleteEndpoint,
  hockeyFantasyTeamEndpoint,
  hockeyFantasyTeamSaveEndpoint,
  hockeyFantasyTeamsEndpoint,
} from './endpoints/hockeyFantasyTeams'
import {
  hockeyMemberDeleteEndpoint,
  hockeyMemberEndpoint,
  hockeyMemberSaveEndpoint,
} from './endpoints/hockeyMembers'
import {
  hockeyPushNotificationQueueEndpoint,
  hockeyPushNotificationResultEndpoint,
  hockeyPushNotificationsDueEndpoint,
  hockeyPushNotificationStartEndpoint,
} from './endpoints/hockeyPushNotifications'
import {
  hockeyTradeArticleEndpoint,
  hockeyTradeArticlePublishEndpoint,
  hockeyTradeArticleSaveEndpoint,
} from './endpoints/hockeyTradeArticles'
import {
  nhlTradeApproveEndpoint,
  nhlTradeAssetEndpoint,
  nhlTradeCancelEndpoint,
  nhlTradeDeleteEndpoint,
  nhlTradeReprocessEndpoint,
  nhlTradeRevertEndpoint,
  nhlTradesDetectEndpoint,
  nhlTradeTestEndpoint,
} from './endpoints/nhlTrades'
import {
  nhlCapSummariesEndpoint,
  nhlCareerSaveEndpoint,
  nhlCareerStatusEndpoint,
  nhlImportStartEndpoint,
  nhlImportStatusEndpoint,
  nhlInjuryClearEndpoint,
  nhlInjurySaveEndpoint,
  nhlPlayerSaveEndpoint,
  nhlPlayerStatsDeleteEndpoint,
  nhlPlayerStatsSaveEndpoint,
  nhlTeamSaveEndpoint,
} from './endpoints/nhlData'
import { locales } from './locales'
import { migrations } from './migrations'
import { personalCollections, personalGlobals } from './personal'
import { photoVariants } from './personal/collections/PersonalPhotos'
import { flickrGalleryEndpoint, flickrSyncEndpoint } from './personal/flickr/endpoints'
import { requestSizeLimit } from './requestSizeLimit'
import { s3StorageAdapter } from './storage/s3'
import { timezones } from './timezones'
import { vigorCollections, vigorGlobals } from './vigor'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/**
 * Public origin the admin panel is served from, e.g. `https://cms.example.com`.
 * It must exactly match the URL in the browser's address bar (scheme + host + port),
 * otherwise Payload's CSRF protection rejects cookie-authenticated requests.
 */
const serverURL = process.env.SERVER_URL?.replace(/\/+$/, '') || ''

/**
 * Additional origins (comma-separated) allowed to call the API with credentials,
 * e.g. a separate frontend: `https://www.example.com,https://preview.example.com`.
 */
const allowedOrigins = [
  serverURL,
  ...(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
].filter(Boolean)

export default buildConfig({
  admin: {
    components: {
      // The NHL Data group: screens for the HockeyPoolCap API's NHL data (src/components/NhlData)
      afterNavLinks: [
        // Clients' marketing emails (src/edm), with a screen of the contacts who can get them
        '/components/Marketing/MarketingNavLinks#MarketingNavLinks',
        '/components/NhlData/NhlNavLinks#NhlNavLinks',
        // The Hockolic app's accounts, kept in the HockeyPoolCap API (src/components/HockeyAccounts)
        '/components/HockeyAccounts/AccountNavLinks#AccountNavLinks',
      ],
      // "Sign in with a passkey" under the login form (src/passkeys)
      afterLogin: ['/components/PasskeyLogin#PasskeyLogin'],
      views: {
        // The clients an EDM can go to (src/edm/eligibility.ts)
        edmContacts: {
          Component: '/components/Marketing/EdmContactsView#EdmContactsView',
          exact: true,
          path: '/edm-contacts',
        },
        // The app's accounts: read and changed through the HockeyPoolCap API's /api/v1/admin/users endpoints
        // (src/endpoints/hockeyAccounts.ts); nothing about them is stored here
        hockeyAccount: {
          Component: '/components/HockeyAccounts/HockeyAccountView#HockeyAccountView',
          exact: true,
          path: '/hockey-accounts/:id',
        },
        hockeyAccounts: {
          Component: '/components/HockeyAccounts/HockeyAccountsView#HockeyAccountsView',
          exact: true,
          path: '/hockey-accounts',
        },
        // The NHL data in the HockeyPoolCap API's PostgreSQL database, read and changed through its admin
        // endpoints (src/nhl/hockeyApi.ts); nothing is stored here
        nhlImport: {
          Component: '/components/NhlData/NhlImportView#NhlImportView',
          exact: true,
          path: '/nhl/import',
        },
        nhlPlayer: {
          Component: '/components/NhlData/NhlPlayerView#NhlPlayerView',
          exact: true,
          path: '/nhl/players/:id',
        },
        nhlPlayers: {
          Component: '/components/NhlData/NhlPlayersView#NhlPlayersView',
          exact: true,
          path: '/nhl/players',
        },
        nhlReview: {
          Component: '/components/NhlData/NhlReviewView#NhlReviewView',
          exact: true,
          path: '/nhl/review',
        },
        nhlTeam: {
          Component: '/components/NhlData/NhlTeamView#NhlTeamView',
          exact: true,
          path: '/nhl/teams/:abbreviation',
        },
        nhlTeams: {
          Component: '/components/NhlData/NhlTeamsView#NhlTeamsView',
          exact: true,
          path: '/nhl/teams',
        },
        // NHL trades on their way from the league's announcement to the app (the API's trade pipeline)
        nhlTrade: {
          Component: '/components/NhlData/NhlTradeView#NhlTradeView',
          exact: true,
          path: '/nhl/trades/:id',
        },
        nhlTrades: {
          Component: '/components/NhlData/NhlTradesView#NhlTradesView',
          exact: true,
          path: '/nhl/trades',
        },
        // Two-factor setup and login check, see src/proxy.ts; passkeys are managed here too
        twoFactor: {
          Component: '/components/TwoFactorView#TwoFactorView',
          exact: true,
          path: '/2fa',
        },
      },
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
    // Default list plus cities such as Hong Kong and Paris, for event dates
    timezones,
    user: Users.slug,
  },
  collections: [
    Users,
    Media,
    Posts,
    ...personalCollections,
    Pages,
    Profiles,
    Clients,
    ...edmCollections,
    Organizations,
    Events,
    Companies,
    EventExhibitors,
    ChatSessions,
    ChatMessages,
    ChatReports,
    MarketMaterials,
    MarketPrices,
    PushNotifications,
    HockeyMembers,
    HockeyFantasyLeagues,
    HockeyFantasyTeams,
    HockeyPushNotifications,
    HockeyTradeArticles,
    // One-time-use App Store offer codes, handed out by the personal website's redeem link
    OfferCodes,
    ...vigorCollections,
  ],
  cors: allowedOrigins,
  csrf: allowedOrigins,
  db: mongooseAdapter({
    connectOptions: {
      maxPoolSize: Number(process.env.DATABASE_MAX_POOL_SIZE || 10),
      serverSelectionTimeoutMS: 10_000,
    },
    // Data changes (src/migrations) run once by themselves when the server starts in production;
    // locally, run `pnpm payload migrate`
    prodMigrations: migrations,
    url: process.env.DATABASE_URL || '',
  }),
  editor: lexicalEditor(),
  // Sends emails such as "forgot password" over SMTP (e.g. Amazon SES) when SMTP_HOST is set
  email: smtpAdapter(),
  endpoints: [
    flickrGalleryEndpoint,
    flickrSyncEndpoint,
    appAccountDeleteEndpoint,
    appChatMessagesEndpoint,
    appChatReportAppliedEndpoint,
    appChatReportsDecidedEndpoint,
    appChatReportsEndpoint,
    appChatSessionSummaryEndpoint,
    appChatSessionsToSummarizeEndpoint,
    appClientByAccountEndpoint,
    appClientsEndpoint,
    appClientUpdateEndpoint,
    appCompaniesEndpoint,
    appCompanyEndpoint,
    appCompanyEventsEndpoint,
    appEventExhibitorsEndpoint,
    appEventsEndpoint,
    appEventDiscoveryEndpoint,
    appEventDiscoverySaveEndpoint,
    appExhibitorDiscoveryClaimEndpoint,
    appExhibitorDiscoveryCompaniesEndpoint,
    appExhibitorDiscoveryEnrichmentEndpoint,
    appExhibitorDiscoveryEventsEndpoint,
    appExhibitorDiscoverySaveEndpoint,
    appExhibitorDiscoveryStatusEndpoint,
    appMarketEndpoint,
    appMarketPricesEndpoint,
    appMarketNewsWeekEndpoint,
    appMarketNewsListEndpoint,
    appMarketNewsArticleEndpoint,
    appMarketNewsSaveEndpoint,
    appOrganizationDeleteEndpoint,
    appOrganizationEventDeleteEndpoint,
    appOrganizationEventSaveEndpoint,
    appOrganizationListingEndpoint,
    appOrganizationProductAddEndpoint,
    appOrganizationProductDeleteEndpoint,
    appOrganizationProductPhotoEndpoint,
    appOrganizationProductSaveEndpoint,
    appOrganizationProductsEndpoint,
    appOrganizationSaveEndpoint,
    appOrganizationVerificationEndpoint,
    appVerifiedOrganizationsEndpoint,
    appProductsEndpoint,
    appPushNotificationsDueEndpoint,
    appPushNotificationStartEndpoint,
    appPushNotificationResultEndpoint,
    ...edmEndpoints,
    healthEndpoint,
    hockeyAccountPasskeyDeleteEndpoint,
    hockeyAccountPasswordResetEndpoint,
    hockeyAccountSaveEndpoint,
    hockeyAccountSignOutEndpoint,
    hockeyFantasyLeagueDeleteEndpoint,
    hockeyFantasyLeagueEndpoint,
    hockeyFantasyLeagueSaveEndpoint,
    hockeyFantasyLeaguesEndpoint,
    hockeyFantasyPointsAddEndpoint,
    hockeyFantasyTeamCreateEndpoint,
    hockeyFantasyTeamDeleteEndpoint,
    hockeyFantasyTeamEndpoint,
    hockeyFantasyTeamSaveEndpoint,
    hockeyFantasyTeamsEndpoint,
    hockeyMemberDeleteEndpoint,
    hockeyMemberEndpoint,
    hockeyMemberSaveEndpoint,
    hockeyPushNotificationQueueEndpoint,
    hockeyPushNotificationResultEndpoint,
    hockeyPushNotificationsDueEndpoint,
    hockeyPushNotificationStartEndpoint,
    hockeyTradeArticleEndpoint,
    hockeyTradeArticlePublishEndpoint,
    hockeyTradeArticleSaveEndpoint,
    nhlTradeApproveEndpoint,
    nhlTradeAssetEndpoint,
    nhlTradeCancelEndpoint,
    nhlTradeDeleteEndpoint,
    nhlTradeReprocessEndpoint,
    nhlTradeRevertEndpoint,
    nhlTradesDetectEndpoint,
    nhlTradeTestEndpoint,
    nhlCapSummariesEndpoint,
    nhlCareerSaveEndpoint,
    nhlCareerStatusEndpoint,
    nhlImportStartEndpoint,
    nhlImportStatusEndpoint,
    nhlInjuryClearEndpoint,
    nhlInjurySaveEndpoint,
    nhlPlayerSaveEndpoint,
    nhlPlayerStatsDeleteEndpoint,
    nhlPlayerStatsSaveEndpoint,
    nhlTeamSaveEndpoint,
  ],
  globals: [...personalGlobals, ...edmGlobals, ...vigorGlobals],
  // Sends the EDMs that are due
  jobs: edmJobs,
  // Only fields marked `localized: true` have a version per language; see src/locales.ts
  // Lets MongoDB delete VgemsAI app chats after 90 days, and adds the Research tab's materials the first time
  onInit: async (payload) => {
    await ensureChatRetentionIndexes(payload)
    await seedMarketMaterials(payload)
  },
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales,
  },
  secret: process.env.PAYLOAD_SECRET || '',
  serverURL,
  storage: [s3StorageAdapter],
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  upload: {
    limits: { fileSize: 50 * 1024 * 1024 },
    requestSizeLimit,
    // Image processing on upload, such as cropping (the top-level `sharp` option before Payload 4)
    // and the smaller copies of each Media image and photo (`imageSizes` before Payload 4)
    transformers: [
      sharpTransformer({
        collections: {
          media: { variants: mediaVariants },
          'personal-photos': { variants: photoVariants },
        },
      }),
    ],
  },
})
