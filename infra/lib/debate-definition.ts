// 議論の進行(Step Functionsの定義、JSONPath)。仕様: docs/03-engine/README.md「Step Functionsの状態遷移」
// ${DebatesTable} と ${GenerateTurnFunction} は definitionSubstitutions で置き換える。

const RETRYABLE_ERRORS = [
  'TransientError',
  'Lambda.ServiceException',
  'Lambda.AWSLambdaException',
  'Lambda.SdkClientException',
  'Lambda.TooManyRequestsException',
];

function setStatus(status: string) {
  return {
    TableName: '${DebatesTable}',
    Key: { debateId: { 'S.$': '$.debateId' } },
    UpdateExpression: 'SET #status = :status',
    ConditionExpression: 'attribute_exists(debateId)',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: { ':status': { S: status } },
  };
}

const catchToFailed = [{ ErrorEquals: ['States.ALL'], ResultPath: '$.error', Next: 'MarkFailed' }];

export function buildDebateDefinition() {
  return {
    Comment: 'Agorawl: 1ターンずつ発言を生成し、最終ターンで終了する',
    StartAt: 'Initialize',
    States: {
      Initialize: {
        Type: 'Task',
        Resource: 'arn:aws:states:::dynamodb:updateItem',
        Parameters: { ...setStatus('running'), ReturnValues: 'ALL_NEW' },
        ResultSelector: { 'maxTurns.$': 'States.StringToJson($.Attributes.maxTurns.N)' },
        ResultPath: '$.config',
        Catch: catchToFailed,
        Next: 'PrepareFirstTurn',
      },
      PrepareFirstTurn: {
        Type: 'Pass',
        Parameters: { 'debateId.$': '$.debateId', 'maxTurns.$': '$.config.maxTurns', turn: 1 },
        Next: 'GenerateTurn',
      },
      GenerateTurn: {
        Type: 'Task',
        Resource: 'arn:aws:states:::lambda:invoke',
        Parameters: {
          FunctionName: '${GenerateTurnFunction}',
          Payload: { 'debateId.$': '$.debateId', 'turn.$': '$.turn' },
        },
        ResultPath: null,
        Retry: [{ ErrorEquals: RETRYABLE_ERRORS, IntervalSeconds: 2, MaxAttempts: 3, BackoffRate: 2 }],
        Catch: catchToFailed,
        Next: 'IsLastTurn',
      },
      IsLastTurn: {
        Type: 'Choice',
        Choices: [{ Variable: '$.turn', NumericLessThanPath: '$.maxTurns', Next: 'NextTurn' }],
        Default: 'MarkDone',
      },
      NextTurn: {
        Type: 'Pass',
        Parameters: {
          'debateId.$': '$.debateId',
          'maxTurns.$': '$.maxTurns',
          'turn.$': 'States.MathAdd($.turn, 1)',
        },
        Next: 'GenerateTurn',
      },
      MarkDone: {
        Type: 'Task',
        Resource: 'arn:aws:states:::dynamodb:updateItem',
        Parameters: setStatus('done'),
        ResultPath: null,
        Catch: catchToFailed,
        End: true,
      },
      MarkFailed: {
        Type: 'Task',
        Resource: 'arn:aws:states:::dynamodb:updateItem',
        Parameters: setStatus('failed'),
        ResultPath: null,
        // 議論IDが存在しない場合などは更新できないが、そのまま失敗で終える
        Catch: [{ ErrorEquals: ['States.ALL'], ResultPath: null, Next: 'Failed' }],
        Next: 'Failed',
      },
      Failed: {
        Type: 'Fail',
        Error: 'DebateFailed',
        Cause: '議論の進行に失敗しました。実行履歴の error を確認してください',
      },
    },
  };
}
