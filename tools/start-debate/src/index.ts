// 動作確認用CLI: Debatesに議論を1件登録し、エンジン(Step Functions)を起動して、発言を順に表示する。
// 使い方: npm run start-debate -- "テーマ" [maxTurns]
// 本番スタックには含めない。HTTP APIができるまでの代わり。
import { randomUUID } from 'node:crypto';
import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import {
  LIST_KEY,
  validateDebateSettings,
  type Debate,
  type EngineStartInput,
  type Message,
  type Participant,
} from '@agorawl/contract';

// 動作確認用のモデルの組み合わせ(docs/03-engine/README.md)
const PARTICIPANTS: Participant[] = [
  { role: 'pro', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
  { role: 'con', modelId: 'jp.amazon.nova-2-lite-v1:0' },
  { role: 'moderator', modelId: 'openai.gpt-oss-120b-1:0' },
];

const ROLE_LABELS = { pro: '賛成', con: '反対', moderator: '司会' } as const;
const POLL_INTERVAL_MS = 3000;

async function main() {
  const [theme, maxTurnsArg] = process.argv.slice(2);
  if (!theme) {
    console.error('使い方: npm run start-debate -- "テーマ" [maxTurns(5〜19の奇数、省略時5)]');
    process.exit(1);
  }
  const maxTurns = maxTurnsArg ? Number(maxTurnsArg) : 5;

  const errors = validateDebateSettings({ theme, maxTurns, participants: PARTICIPANTS });
  if (errors.length > 0) {
    errors.forEach((e) => console.error(`エラー: ${e}`));
    process.exit(1);
  }

  const outputs = await loadStackOutputs(['AgorawlData', 'AgorawlEngine']);
  const debatesTable = outputs.DebatesTableName;
  const messagesTable = outputs.MessagesTableName;
  const stateMachineArn = outputs.StateMachineArn;

  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const debate: Debate = {
    debateId: randomUUID(),
    ownerId: 'local-cli', // HTTP APIができるまでの仮の作成者
    theme: theme.trim(),
    status: 'running',
    participants: PARTICIPANTS,
    maxTurns,
    createdAt: new Date().toISOString(),
    listKey: LIST_KEY,
  };
  await ddb.send(new PutCommand({ TableName: debatesTable, Item: debate }));

  const input: EngineStartInput = { debateId: debate.debateId };
  const exec = await new SFNClient({}).send(
    new StartExecutionCommand({ stateMachineArn, name: debate.debateId, input: JSON.stringify(input) }),
  );
  console.log(`議論ID: ${debate.debateId}`);
  console.log(`テーマ: ${debate.theme}(${maxTurns}ターン)`);
  console.log(`実行: ${exec.executionArn}\n`);

  // 発言を順に表示する(turn で重複を除く)
  let shown = 0;
  for (;;) {
    const res = await ddb.send(
      new QueryCommand({
        TableName: messagesTable,
        KeyConditionExpression: 'debateId = :id AND #turn > :shown',
        ExpressionAttributeNames: { '#turn': 'turn' },
        ExpressionAttributeValues: { ':id': debate.debateId, ':shown': shown },
      }),
    );
    for (const m of (res.Items ?? []) as Message[]) {
      if (m.turn !== shown + 1) break;
      console.log(`── ターン${m.turn} ${ROLE_LABELS[m.role]}(${m.modelId})`);
      console.log(`${m.content}\n`);
      shown = m.turn;
    }

    const current = await ddb.send(
      new GetCommand({ TableName: debatesTable, Key: { debateId: debate.debateId } }),
    );
    const status = (current.Item as Debate | undefined)?.status;
    if (status === 'failed') {
      console.error('議論が失敗しました。Step Functionsの実行履歴を確認してください。');
      process.exit(1);
    }
    if (status === 'done' && shown >= maxTurns) break;
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  console.log('議論が完了しました。');
}

async function loadStackOutputs(stackNames: string[]): Promise<Record<string, string>> {
  const cfn = new CloudFormationClient({});
  const outputs: Record<string, string> = {};
  for (const StackName of stackNames) {
    const res = await cfn.send(new DescribeStacksCommand({ StackName }));
    for (const o of res.Stacks?.[0]?.Outputs ?? []) {
      if (o.OutputKey && o.OutputValue) outputs[o.OutputKey] = o.OutputValue;
    }
  }
  return outputs;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
