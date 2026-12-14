import { startEmailBrowserFixture } from '../tests/email-browser-fixture.js';
import { backfillLeadPhoneCanonical } from '../src/modules/leads/lead-phone-backfill.js';
// Standalone fixture process: temporary SQLite, no production accounts or HTTP backdoors.
import { authFixture } from '../tests/auth-fixture.js';
import { writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { LocalStorage } from '../src/infrastructure/storage/local-storage.js';
import { seedDemoProperties } from '../src/modules/properties/demo-seed.js';
import { leadSearch } from '../src/modules/leads/leads.repository.js';
import { preparePublicChatListing } from '../tests/public-chat-fixture.js';
import { seedAgentPerformanceBrowserFixture } from '../tests/agent-performance-browser-fixture.js';
import { clientPortalBrowserMail } from '../tests/client-portal-browser-mail.js';

const password = process.env.STAFF_E2E_PASSWORD;

process.env.INQUIRY_RELAY_SECRET ??=
  'test-only-inquiry-relay-secret-for-browser-fixtures';

if (!password || password.length < 12 || password.length > 128)
  throw new Error('STAFF_E2E_PASSWORD must be 12-128 characters');

const publicChat = process.env.STAFF_E2E_PUBLIC_CHAT === '1';
const transactionalEmails = process.env.STAFF_E2E_TRANSACTIONAL_EMAILS === '1';
const portalMail =
  process.env.STAFF_E2E_CLIENT_PORTAL === '1'
    ? await clientPortalBrowserMail()
    : undefined;
const fixture = await authFixture({
  documents: process.env.STAFF_E2E_DOCUMENTS === '1',
  publicChat,
  email: process.env.STAFF_E2E_EMAIL === '1',
  transactionalEmails,
  notificationRedis: process.env.STAFF_E2E_NOTIFICATION_REDIS === '1',
  ...(portalMail ? { clientPortal: { sender: portalMail.sender } } : {}),
});
const closeEmailFixture =
  process.env.STAFF_E2E_EMAIL === '1' || transactionalEmails
    ? await startEmailBrowserFixture(fixture)
    : undefined;

if (publicChat || process.env.STAFF_E2E_SEED_PROPERTIES !== '0')
  await seedDemoProperties(
    fixture.database,
    new LocalStorage(fixture.env.STORAGE_ROOT, fixture.env.PUBLIC_ORIGIN),
  );
if (publicChat) await preparePublicChatListing(fixture.database);
if (process.env.STAFF_E2E_STATE_FILE)
  await writeFile(
    process.env.STAFF_E2E_STATE_FILE,
    JSON.stringify({ databaseUrl: fixture.env.DATABASE_URL, pid: process.pid }),
    { mode: 0o600 },
  );

for (const role of ['admin', 'manager', 'agent'] as const)
  await fixture.operator.create({
    name: `E2E ${role}`,
    email: `e2e-${role}@example.com`,
    password,
    role,
  });
// Property browser workers reuse their own role sessions, leaving authentication
// test accounts and the real sign-in limiter independent of workflow coverage.
for (const project of ['desktop', 'mobile'])
  for (const role of ['admin', 'manager', 'agent'] as const)
    await fixture.operator.create({
      name: `Property E2E ${project} ${role}`,
      email: `e2e-property-${project}-${role}@example.com`,
      password,
      role,
    });

// Data-tool suites keep real sign-in quotas independent of property workflows.
for (const namespace of [
  'arabic-english-support',
  'activity-log',
  'client-portal',
  'deal-commissions',
  'csv-export',
  'lead-import',
  'property-import',
  'lead-temperature',
])
  for (const project of ['desktop', 'mobile'])
    for (const role of ['admin', 'manager', 'agent'] as const)
      await fixture.operator.create({
        name: `ZZ Data tools ${namespace} ${project} ${role}`,
        email: `e2e-${namespace}-${project}-${role}@example.com`,
        password,
        role,
      });

// Financial journeys need a second isolated Agent for own-record disclosure checks.
for (const project of ['desktop', 'mobile'])
  await fixture.operator.create({
    name: `Deal commissions ${project} other Agent`,
    email: `e2e-deal-commissions-${project}-other-agent@example.com`,
    password,
    role: 'agent',
  });

// The gallery test signs in independently of the property worker's session cache.
await fixture.operator.create({
  name: 'Gallery E2E Manager',
  email: 'e2e-gallery-manager@example.com',
  password,
  role: 'manager',
});

await fixture.operator.create({
  name: 'E2E transition Agent',
  email: 'e2e-transition@example.com',
  password,
  role: 'agent',
});

// Navigation checks have a separate per-account sign-in budget from auth tests.
for (const project of ['desktop', 'mobile'])
  await fixture.operator.create({
    name: `Navigation E2E ${project}`,
    email: `e2e-navigation-${project}@example.com`,
    password,
    role: 'manager',
  });

// Lead workflows have independent identities so permissions and reassignment
// checks cannot interfere with property/authentication test accounts.
for (const project of ['desktop', 'mobile'])
  for (const identity of ['admin', 'manager', 'agent', 'other-agent'] as const)
    await fixture.operator.create({
      name: `Lead E2E ${project} ${identity}`,
      email: `e2e-lead-${project}-${identity}@example.com`,
      password,
      role: identity === 'other-agent' ? 'agent' : identity,
    });

// Notification journeys keep independent sessions for the sender and recipients.
for (const project of ['desktop', 'mobile'])
  for (const identity of ['manager', 'agent', 'other-agent'] as const)
    await fixture.operator.create({
      name: `Notification E2E ${project} ${identity}`,
      email: `e2e-notification-${project}-${identity}@example.com`,
      password,
      role: identity === 'manager' ? 'manager' : 'agent',
    });

// Pipeline tests have their own sign-in budget alongside the lead regression suite.
for (const project of ['desktop', 'mobile'])
  for (const role of ['manager', 'agent'] as const)
    await fixture.operator.create({
      name: `Pipeline E2E ${project} ${role}`,
      email: `e2e-pipeline-${project}-${role}@example.com`,
      password,
      role,
    });

// Contact journeys use a separate budget from existing lead/pipeline checks.
for (const project of ['desktop', 'mobile'])
  for (const role of ['manager', 'agent'] as const)
    await fixture.operator.create({
      name: `Contact E2E ${project} ${role}`,
      email: `e2e-contact-${project}-${role}@example.com`,
      password,
      role,
    });

// Viewing journeys do not consume existing lead/pipeline sign-in budgets.
for (const project of ['desktop', 'mobile'])
  for (const identity of ['manager', 'agent', 'other-agent'] as const)
    await fixture.operator.create({
      name: `Viewing E2E ${project} ${identity}`,
      email: `e2e-viewing-${project}-${identity}@example.com`,
      password,
      role: identity === 'manager' ? 'manager' : 'agent',
    });

// Dashboard acceptance runs in a separate disposable process, so exact agency
// totals cannot be changed by legacy lead/viewing/task fixtures or other suites.
if (process.env.STAFF_E2E_DASHBOARD_ONLY === '1') {
  for (const identity of [
    'admin',
    'manager',
    'agent',
    'other-agent',
    'empty-agent',
  ] as const)
    await fixture.operator.create({
      name: `Dashboard E2E ${identity}`,
      email: `e2e-dashboard-${identity}@example.com`,
      password,
      role: identity === 'admin' || identity === 'manager' ? identity : 'agent',
    });

  const agent = await fixture.database.user.findUniqueOrThrow({
    where: { email: 'e2e-dashboard-agent@example.com' },
  });
  const other = await fixture.database.user.findUniqueOrThrow({
    where: { email: 'e2e-dashboard-other-agent@example.com' },
  });
  const now = new Date();
  const dubai = new Date(now.getTime() + 4 * 3_600_000);
  const daysSinceMonday = (dubai.getUTCDay() + 6) % 7;
  const weekStart = new Date(
    Date.UTC(
      dubai.getUTCFullYear(),
      dubai.getUTCMonth(),
      dubai.getUTCDate() - daysSinceMonday,
    ) -
      4 * 3_600_000,
  );
  const sources = ['website', 'call', 'walk_in'] as const;
  const stages = [
    'won',
    'new',
    'contacted',
    'viewing_scheduled',
    'offer',
    'lost',
    'won',
    'new',
    'contacted',
    'new',
  ] as const;

  for (let index = 0; index < 10; index++) {
    const assigned = index < 6 ? agent : index < 9 ? other : null;
    const data = {
      name: `Dashboard fixture ${String(index + 1).padStart(2, '0')}`,
      phone: '+971 50 123 4567',
      email: null,
      propertyTitleSnapshot: null,
    };

    await fixture.database.lead.create({
      data: {
        ...data,
        ...leadSearch(data),
        purpose: 'sale',
        source: sources[index % 3]!,
        stage: stages[index]!,
        assignedAgentId: assigned?.id ?? null,
        assignedAgentNameSnapshot: assigned?.name ?? null,
        createdAt: [0, 1, 6].includes(index)
          ? weekStart
          : new Date(weekStart.getTime() - 86_400_000),
      },
    });
  }
} else {
  if (process.env.STAFF_E2E_AGENT_PERFORMANCE === '1')
    await seedAgentPerformanceBrowserFixture(fixture, password);

  // A started appointment exercises feedback without weakening booking-time rules.
  const viewingProperty = await fixture.database.property.findFirst({
    where: { publishingState: 'published', availability: 'available' },
  });
  if (viewingProperty)
    for (const project of ['desktop', 'mobile']) {
      const agent = await fixture.database.user.findUniqueOrThrow({
        where: { email: `e2e-viewing-${project}-agent@example.com` },
      });
      const data = {
        name: `Started viewing ${project}`,
        phone: '+971 50 123 4567',
        email: null,
        propertyTitleSnapshot: null,
      };
      const lead = await fixture.database.lead.create({
        data: {
          ...data,
          ...leadSearch(data),
          purpose: 'sale',
          source: 'call',
          assignedAgentId: agent.id,
          assignedAgentNameSnapshot: agent.name,
        },
      });
      await fixture.database.viewing.create({
        data: {
          submissionId: randomUUID(),
          actorScope: agent.id,
          payloadHash: 'disposable-started-viewing-fixture',
          leadId: lead.id,
          propertyId: viewingProperty.id,
          propertyTitleSnapshot: viewingProperty.title,
          propertyLocationSnapshot: viewingProperty.city,
          startsAt: new Date(Date.now() - 3_600_000),
          endsAt: new Date(Date.now() - 1_800_000),
          createdById: agent.id,
        },
      });
    }

  for (const project of ['desktop', 'mobile']) {
    const email = `e2e-lead-${project}-inactive@example.com`;
    const inactive = await fixture.operator.create({
      name: `Lead E2E ${project} inactive agent`,
      email,
      password,
      role: 'agent',
    });
    const data = {
      name: `Inactive assignment ${project}`,
      phone: '+971 50 123 4567',
      email: null,
      propertyTitleSnapshot: null,
    };

    await fixture.database.lead.create({
      data: {
        ...data,
        ...leadSearch(data),
        purpose: 'sale',
        source: 'call',
        assignedAgentId: inactive.id,
        assignedAgentNameSnapshot: inactive.name,
      },
    });
    await fixture.operator.deactivate(email);
  }

  // Task browser cases use isolated identities and deliberately overdue records.
  // These fixtures exist only in the disposable test process, never production.
  for (const project of ['desktop', 'mobile']) {
    for (const suite of ['task', 'task-recovery'])
      for (const identity of ['manager', 'agent', 'other-agent'] as const)
        await fixture.operator.create({
          name: `${suite} E2E ${project} ${identity}`,
          email: `e2e-${suite}-${project}-${identity}@example.com`,
          password,
          role: identity === 'manager' ? 'manager' : 'agent',
        });

    const agent = await fixture.database.user.findUniqueOrThrow({
      where: { email: `e2e-task-${project}-agent@example.com` },
    });

    for (const scenario of ['overdue', 'exact timestamp']) {
      const data = {
        name: `Task ${scenario} ${project}`,
        phone: '+971 50 123 4567',
        email: null,
        propertyTitleSnapshot: null,
      };
      const lead = await fixture.database.lead.create({
        data: {
          ...data,
          ...leadSearch(data),
          purpose: 'sale',
          source: 'call',
          assignedAgentId: agent.id,
          assignedAgentNameSnapshot: agent.name,
        },
      });
      const count = scenario === 'overdue' ? 23 : 1;

      for (let index = 0; index < count; index++)
        await fixture.database.task.create({
          data: {
            submissionId: randomUUID(),
            actorScope: agent.id,
            payloadHash: 'disposable-task-fixture',
            leadId: lead.id,
            title: `Follow-up ${scenario} ${project} ${String(index + 1).padStart(2, '0')}`,
            notes: 'Fictional follow-up for browser acceptance checks.',
            dueAt: new Date(Date.now() - 86_400_000 + index * 1000),
            createdById: agent.id,
          },
        });
    }
  }
}

const port = Number(process.env.PORT ?? 4311);
await backfillLeadPhoneCanonical(fixture.database);
const server = fixture.app.listen(port, '127.0.0.1');
server.once('listening', () => console.info('AUTH_E2E_READY'));

server.on('error', async (error: NodeJS.ErrnoException) => {
  console.error('AUTH_E2E_LISTEN_ERROR', error.code ?? 'UNKNOWN');
  await closeEmailFixture?.();
  await portalMail?.close();
  await fixture.close();
  process.exitCode = 1;
});

let stopping = false;

function stop() {
  if (stopping) return;

  stopping = true;
  fixture.app.closeNotificationStreams();
  server.close(async () => {
    await closeEmailFixture?.();
    await portalMail?.close();
    await fixture.close();
  });
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
