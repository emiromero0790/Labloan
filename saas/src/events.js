const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const crypto = require('crypto');

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-2',
  ...(process.env.DYNAMODB_ENDPOINT ? { endpoint: process.env.DYNAMODB_ENDPOINT } : {}),
});
const ddb = DynamoDBDocumentClient.from(client);
const TABLE = process.env.EVENTS_TABLE || 'equipment_events';

// La clave se construye SIEMPRE en el servidor con la organizacion autorizada
const pk = (orgId, equipmentId) => `ORG#${orgId}#EQ#${equipmentId}`;

async function recordEvent({ orgId, equipmentId, type, userId, detail }) {
  const ts = new Date().toISOString();
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: { pk: pk(orgId, equipmentId), sk: `TS#${ts}#${crypto.randomUUID()}`, type, userId, detail: detail || {}, ts },
  }));
}

async function listEvents({ orgId, equipmentId }) {
  const r = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'pk = :pk',
    ExpressionAttributeValues: { ':pk': pk(orgId, equipmentId) },
    ScanIndexForward: false,
    Limit: 100,
  }));
  return r.Items.map(({ type, userId, detail, ts }) => ({ type, userId, detail, ts }));
}

module.exports = { recordEvent, listEvents };
