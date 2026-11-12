// 認証(Cognito)。仕様: docs/04-app/README.md「認証」
import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { AccountRecovery, OAuthScope, UserPool, UserPoolClient, UserPoolClientIdentityProvider } from 'aws-cdk-lib/aws-cognito';
import type { Construct } from 'constructs';

/** 開発用のSPAのURL(Viteの既定) */
export const DEV_WEB_ORIGIN = 'http://localhost:5173';

export interface AuthStackProps extends StackProps {
  /** SPAを配信するCloudFrontのオリジン(HostingStack) */
  webOrigin: string;
}

export class AuthStack extends Stack {
  readonly userPool: UserPool;
  readonly webClient: UserPoolClient;
  /** マネージドログイン画面のドメイン(https://….amazoncognito.com) */
  readonly domainBaseUrl: string;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    // セルフサインアップは無効。ユーザーは管理者がAWS CLIで作る
    this.userPool = new UserPool(this, 'Users', {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      accountRecovery: AccountRecovery.EMAIL_ONLY,
      // 開発初期はDESTROY。本番運用の前にRETAINへ戻す(docs/01-architecture/README.md)
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // マネージドログイン画面のドメイン。接頭辞はリージョン内で重複しないよう、アカウントIDを付ける
    const domain = this.userPool.addDomain('Domain', { cognitoDomain: { domainPrefix: `agorawl-${this.account}` } });

    // SPA用。ブラウザはシークレットを安全に持てないため、シークレットなしで認可コードと PKCE を使う
    this.webClient = this.userPool.addClient('Web', {
      generateSecret: false,
      // 画面なしの動作確認用(tools/call-api)。AWSの認証情報が要るため、ブラウザからは使えない
      authFlows: { adminUserPassword: true },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [OAuthScope.OPENID, OAuthScope.EMAIL, OAuthScope.PROFILE],
        callbackUrls: [`${DEV_WEB_ORIGIN}/`, `${props.webOrigin}/`],
        logoutUrls: [`${DEV_WEB_ORIGIN}/`, `${props.webOrigin}/`],
      },
      supportedIdentityProviders: [UserPoolClientIdentityProvider.COGNITO],
      preventUserExistenceErrors: true,
    });

    new CfnOutput(this, 'UserPoolId', { value: this.userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: this.webClient.userPoolClientId });
    this.domainBaseUrl = domain.baseUrl();
    new CfnOutput(this, 'CognitoDomain', { value: this.domainBaseUrl });
  }
}
