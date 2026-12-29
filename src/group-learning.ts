import {db} from './db.js';
import type {GroupPlatform} from './group-help.js';

// Only non-destructive, versioned dashboard guidance can be learned automatically.
export const reusableTopics = ['data_usage','voucher_creation','voucher_creation_package','portal_qr',
  'portal_packages','package_speed','speed_change'] as const;
export type ReusableTopic = typeof reusableTopics[number];
export interface GroupMemory {
  articles?(): Promise<{question:string;answer:string;language:'sw'|'en'}[]>;
  examples(): Promise<{question:string;topic:string}[]>;
  confirm(inbound:string,topic:ReusableTopic): Promise<void>;
}

export function groupMemory(account:string, group:string, platform:GroupPlatform): GroupMemory {
  return {
    async articles() {
      const {rows}=await db.query<{question:string;answer:string;language:'sw'|'en'}>(`
        SELECT title AS question,content AS answer,
          CASE WHEN tags ~ '(^|[ ,])group-guide-en([ ,]|$)' THEN 'en' ELSE 'sw' END AS language
        FROM knowledge WHERE system=$1 AND published AND length(content)<=400
          AND tags ~ '(^|[ ,])group-guide-(en|sw)([ ,]|$)'
        ORDER BY updated_at DESC LIMIT 16`,[platform]);
      return rows;
    },
    async examples() {
      const {rows} = await db.query<{question:string;topic:string}>(`
        SELECT question_excerpt AS question,resolution_topic AS topic FROM (
          SELECT question_excerpt,resolution_topic,resolved_at,
            row_number() OVER (PARTITION BY resolution_topic ORDER BY resolved_at DESC) AS rank
          FROM whatsapp_group_answers
          WHERE account_id=$1 AND group_jid=$2 AND resolution_platform=$3 AND resolved_at IS NOT NULL
            AND sent_at > now()-interval '7 days' AND question_excerpt IS NOT NULL
        ) AS recent WHERE rank<=2 ORDER BY resolved_at DESC LIMIT 10`,[account,group,platform]);
      return rows;
    },
    async confirm(inbound,topic) {
      await db.query(`UPDATE whatsapp_group_answers g
        SET resolved_at=now(),resolution_platform=$3,resolution_topic=$5
        FROM accounts a WHERE a.id=g.account_id AND a.enabled AND a.help_groups->>$2=$3
          AND NOT ($2=ANY(a.alert_group_jids)) AND g.account_id=$1 AND g.group_jid=$2 AND g.inbound_id=$4
          AND g.kind='text' AND g.sent_at IS NOT NULL AND g.resolved_at IS NULL AND g.question_excerpt IS NOT NULL
          AND g.sent_at>now()-interval '8 minutes'`,[account,group,platform,inbound,topic]);
    },
  };
}
