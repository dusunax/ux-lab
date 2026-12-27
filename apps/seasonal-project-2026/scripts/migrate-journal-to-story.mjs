// 저장된 Journal을 Story로 한 번 옮긴다. 글과 id는 바꾸지 않는다.
//   node --env-file=.env.local scripts/migrate-journal-to-story.mjs                  개수만 센다
//   node --env-file=.env.local scripts/migrate-journal-to-story.mjs --apply <백업 파일>  백업한 뒤 옮긴다
// 백업에는 사용자의 글이 들어 있으므로 레포 밖에 둔다.
import { writeFileSync } from 'node:fs';
import neo4j from 'neo4j-driver';

const { NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE } = process.env;
const [mode, backupPath] = process.argv.slice(2);
if (mode && (mode !== '--apply' || !backupPath)) throw new Error('쓰는 법: [--apply <백업 파일>]');

const driver = neo4j.driver(NEO4J_URI, neo4j.auth.basic(NEO4J_USERNAME, NEO4J_PASSWORD), { disableLosslessIntegers: true });
const session = driver.session({ database: NEO4J_DATABASE || undefined });

const COUNT = `
  RETURN COUNT { (:Journal) } AS journals, COUNT { (:Story) } AS stories,
    COUNT { (e:Entity) WHERE e.journalId IS NOT NULL } AS journalIds, COUNT { (e:Entity) WHERE e.storyId IS NOT NULL } AS storyIds,
    COUNT { () } AS nodes, COUNT { ()-->() } AS relationships`;
const count = async (tx) => (await tx.run(COUNT)).records[0].toObject();

try {
  console.log('저장소:', new URL(NEO4J_URI).host);
  console.log('지금:', await count(session));
  if (mode) {
    const after = await session.executeWrite(async (tx) => {
      const before = await count(tx);
      if (before.stories) throw new Error('Story가 이미 있어 멈춘다. 옮기기 전에 새 코드가 저장했는지 확인한다.');
      const nodes = await tx.run('MATCH (n) RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS properties');
      const relationships = await tx.run(
        'MATCH (a)-[r]->(b) RETURN elementId(a) AS from, elementId(b) AS to, type(r) AS type, properties(r) AS properties',
      );
      const backup = { nodes: nodes.records.map((r) => r.toObject()), relationships: relationships.records.map((r) => r.toObject()) };
      // wx: 이미 있는 백업을 덮지 않는다
      writeFileSync(backupPath, JSON.stringify(backup), { mode: 0o600, flag: 'wx' });
      await tx.run('MATCH (n:Journal) SET n:Story REMOVE n:Journal');
      await tx.run('MATCH (e:Entity) WHERE e.journalId IS NOT NULL SET e.storyId = e.journalId REMOVE e.journalId');
      const result = await count(tx);
      const expected = { ...before, journals: 0, stories: before.journals, journalIds: 0, storyIds: before.journalIds + before.storyIds };
      if (JSON.stringify(result) !== JSON.stringify(expected)) throw new Error(`옮긴 뒤 개수가 맞지 않아 되돌린다: ${JSON.stringify(result)}`);
      return result;
    });
    await session.run('DROP CONSTRAINT journal_id IF EXISTS');
    await session.run('CREATE CONSTRAINT story_id IF NOT EXISTS FOR (story:Story) REQUIRE story.id IS UNIQUE');
    console.log('옮긴 뒤:', after);
  }
} finally {
  await session.close();
  await driver.close();
}
