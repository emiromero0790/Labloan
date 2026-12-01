require('dotenv').config();
const { DynamoDBClient, CreateTableCommand } = require('@aws-sdk/client-dynamodb');

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'us-east-2',
  ...(process.env.DYNAMODB_ENDPOINT ? { endpoint: process.env.DYNAMODB_ENDPOINT } : {}),
});

(async () => {
  try {
    await client.send(new CreateTableCommand({
      TableName: process.env.EVENTS_TABLE || 'equipment_events',
      AttributeDefinitions: [
        { AttributeName: 'pk', AttributeType: 'S' },
        { AttributeName: 'sk', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    }));
    console.log('Tabla creada');
  } catch (e) {
    if (e.name === 'ResourceInUseException') console.log('La tabla ya existe');
    else throw e;
  }
})().catch(e => { console.error(e); process.exit(1); });
