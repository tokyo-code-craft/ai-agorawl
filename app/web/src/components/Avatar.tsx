// 討論者のアイコン(発言の横、議論の画面の見出し、一覧のカード)。仕様: docs/04-app/README.md「発言のアイコン」
import { characterIcon } from '../logic';

/** 立ち絵の頭から胸のあたりの丸いアイコン。立ち絵のないモデルは空の丸。色は role(先攻・後攻)で分ける */
export function Avatar({ modelId, role }: { modelId: string; role: string }) {
  const icon = characterIcon(modelId);
  return (
    <div className={`avatar ${role}`} title={icon?.name}>
      {icon && <img src={icon.src} alt={icon.name} width={56} height={56} loading="lazy" />}
    </div>
  );
}
