/* global process, URL, console */
// Stub local de discordia-servers para probar la web sin el backend real.
// Implementa los endpoints de /servers, /invites y /categories en memoria,
// sembrados con un servidor/channel/category demo alineados con los
// SERVER_ID/CHANNEL_ID que genera ./dev.sh (por env o UUIDs propios).
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.SERVERS_STUB_PORT ?? 4020);

const NOW = new Date().toISOString();
const seedServerId = process.env.SERVER_ID ?? randomUUID();
const seedChannelId = process.env.CHANNEL_ID ?? randomUUID();
const seedCategoryId = randomUUID();
const ALICE = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1';

const servers = [
  {
    id: seedServerId,
    name: 'Demo Server',
    iconUrl: null,
    ownerId: ALICE,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const categories = [
  { id: seedCategoryId, serverId: seedServerId, name: 'Texto', position: 0, createdAt: NOW },
];

const channels = [
  {
    id: seedChannelId,
    serverId: seedServerId,
    name: 'general',
    type: 'TEXT',
    topic: 'Canal de prueba',
    categoryId: seedCategoryId,
    position: 0,
    createdAt: NOW,
  },
];

const invites = [];

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });

const userIdOf = (req) => {
  const header = req.headers['x-user-id'];
  return typeof header === 'string' ? header : 'unknown';
};

const replyError = (res, status, message) =>
  json(res, status, { error: { message, code: 'stub_error' } });

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const parts = url.pathname.split('/').filter(Boolean);
  const userId = userIdOf(req);

  // GET /servers/me
  if (req.method === 'GET' && parts[0] === 'servers' && parts[1] === 'me') {
    json(res, 200, { data: servers });
    return;
  }

  // POST /servers  { name }
  if (req.method === 'POST' && parts[0] === 'servers' && parts.length === 1) {
    const input = await readBody(req);
    if (!input.name) return replyError(res, 400, 'name is required');
    const created = {
      id: randomUUID(),
      name: String(input.name),
      iconUrl: null,
      ownerId: userId,
      createdAt: NOW,
      updatedAt: NOW,
    };
    servers.push(created);
    json(res, 201, created);
    return;
  }

  if (parts[0] === 'servers' && parts.length >= 2 && parts[1] !== 'me') {
    const serverId = parts[1];

    // GET /servers/:serverId
    if (req.method === 'GET' && parts.length === 2) {
      const found = servers.find((entry) => entry.id === serverId);
      if (!found) return replyError(res, 404, 'server not found');
      json(res, 200, found);
      return;
    }

    // GET|POST /servers/:serverId/categories
    if (parts[2] === 'categories' && parts.length === 3) {
      if (req.method === 'GET') {
        json(
          res,
          200,
          categories.filter((entry) => entry.serverId === serverId),
        );
        return;
      }
      if (req.method === 'POST') {
        const input = await readBody(req);
        if (!input.name) return replyError(res, 400, 'name is required');
        const created = {
          id: randomUUID(),
          serverId,
          name: String(input.name),
          position: categories.length,
          createdAt: NOW,
        };
        categories.push(created);
        json(res, 201, created);
        return;
      }
    }

    // GET|POST /servers/:serverId/channels
    if (parts[2] === 'channels' && parts.length === 3) {
      if (req.method === 'GET') {
        json(
          res,
          200,
          channels.filter((entry) => entry.serverId === serverId),
        );
        return;
      }
      if (req.method === 'POST') {
        const input = await readBody(req);
        if (!input.name) return replyError(res, 400, 'name is required');
        const created = {
          id: randomUUID(),
          serverId,
          name: String(input.name),
          type: input.type === 'VOICE' ? 'VOICE' : 'TEXT',
          topic: input.topic ?? null,
          categoryId: input.categoryId ?? null,
          position: channels.length,
          createdAt: NOW,
        };
        channels.push(created);
        json(res, 201, created);
        return;
      }
    }

    // PATCH|DELETE /servers/:serverId/channels/:channelId
    if (parts[2] === 'channels' && parts.length === 4) {
      const channelId = parts[3];
      const found = channels.find((entry) => entry.id === channelId && entry.serverId === serverId);
      if (!found) return replyError(res, 404, 'channel not found');

      if (req.method === 'PATCH') {
        const input = await readBody(req);
        if (input.name !== undefined) found.name = String(input.name);
        if (input.topic !== undefined) found.topic = input.topic;
        if (input.categoryId !== undefined) found.categoryId = input.categoryId;
        json(res, 200, found);
        return;
      }

      if (req.method === 'DELETE') {
        channels.splice(channels.indexOf(found), 1);
        res.writeHead(204);
        res.end();
        return;
      }
    }

    // POST /servers/:serverId/invites
    if (parts[2] === 'invites' && parts.length === 3 && req.method === 'POST') {
      const created = {
        id: randomUUID(),
        serverId,
        code: randomUUID().replace(/-/g, '').slice(0, 8),
        createdBy: userId,
        expiresAt: null,
        maxUses: null,
        uses: 0,
        revokedAt: null,
        createdAt: NOW,
      };
      invites.push(created);
      json(res, 201, created);
      return;
    }
  }

  // GET /invites/:code
  if (req.method === 'GET' && parts[0] === 'invites' && parts.length === 2) {
    const seed = servers[0];
    json(res, 200, {
      serverId: seed?.id ?? seedServerId,
      serverName: seed?.name ?? 'Demo Server',
      serverIconUrl: null,
    });
    return;
  }

  // POST /invites/:code/join
  if (
    req.method === 'POST' &&
    parts[0] === 'invites' &&
    parts.length === 3 &&
    parts[2] === 'join'
  ) {
    json(res, 200, { serverId: seedServerId, alreadyMember: true });
    return;
  }

  replyError(res, 404, 'not found');
});

server.listen(PORT, () => {
  console.log(
    `servers stub listening on ${PORT} (server=${seedServerId}, channel=${seedChannelId})`,
  );
});
