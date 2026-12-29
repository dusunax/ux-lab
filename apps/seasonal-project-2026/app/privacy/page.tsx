// 개인정보처리방침. Google 로그인을 공개하려면 이 주소가 필요하다.
// 저장하는 값이나 글을 보내는 곳이 바뀌면 이 글과 시행일도 함께 고친다.
import type { Metadata } from 'next';
import '../styles/privacy.css';

export const metadata: Metadata = {
  title: '개인정보처리방침',
  description: '밤하늘 이어보기가 저장하는 정보와 지우는 방법이에요.',
};

const ISSUES_URL = 'https://github.com/dusunax/ux-lab/issues';

export default function PrivacyPage() {
  return (
    <main className="privacy">
      <article>
        {/* 밤하늘은 문서를 새로 열 때 시작하므로 next/link 대신 일반 링크를 쓴다 */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">밤하늘로 돌아가기</a>
        <h1>개인정보처리방침</h1>
        <p className="privacy-date">2026년 12월 29일부터 적용돼요.</p>

        <h2>로그인하지 않았을 때</h2>
        <p>글과 밤하늘 가운데 글자, 직접 고른 별 종류, 별자리는 지금 쓰는 브라우저에만 저장돼요.</p>

        <h2>로그인했을 때 저장하는 정보</h2>
        <p>다른 기기에서도 글을 이어 쓸 수 있게 아래 정보를 저장해요.</p>
        <ul>
          <li>Google 계정을 구분하는 고유 번호</li>
          <li>유저네임과 가입한 시각</li>
          <li>이야기 제목과 쓴 글, 글에서 뽑은 낱말, 낱말 사이의 관계</li>
          <li>직접 고른 별 종류</li>
          <li>이름 지은 별자리</li>
          <li>글과 별자리를 마지막으로 저장한 시각</li>
        </ul>
        <p>Google 계정의 이메일, 이름, 사진은 받지 않아요. 로그인 상태는 쿠키에 최대 30일 동안 남아요.</p>
        <p>운영자는 저장소를 관리하면서 저장된 글을 볼 수 있어요. 민감한 내용은 적지 않는 것이 좋아요.</p>

        <h2>AI 분석을 켰을 때</h2>
        <p>AI 분석은 계정 팝업에서 직접 켤 때만 작동해요. 언제든 끌 수 있고, 끄면 글을 더 보내지 않아요.</p>
        <ul>
          <li>글을 OpenRouter를 거쳐 외부 AI 회사에 보내요. 회사는 그때그때 다르고 해외에 있을 수 있어요.</li>
          <li>계정 번호와 유저네임은 보내지 않아요. 글에 적은 이름이나 내용은 그대로 전달돼요.</li>
          <li>글을 보관하지 않는 회사만 쓰도록 요청해요. 다만 아동 성착취물로 의심되는 내용은 OpenRouter가 보관할 수 있어요.</li>
          <li>별들에게 물어보면 질문과 모든 이야기의 글도 같은 방식으로 보내요. 물어볼 때만 보내고, 질문은 저장하지 않아요.</li>
          <li>켠 시각, 사용한 날짜와 문장 수, 검색 횟수, 분석 결과, 문장의 뜻을 숫자로 바꾼 값을 계정에 저장해요. 꺼도 남고, 계정을 삭제하면 모두 지워져요.</li>
          <li>사용한 사람 수와 요청 수 같은 하루 합계는 계정을 삭제해도 남아요. 누가 무슨 글을 썼는지는 남기지 않아요.</li>
        </ul>

        <h2>이용하는 외부 서비스</h2>
        <ul>
          <li>Google: 로그인, 글꼴</li>
          <li>Neo4j AuraDB: 로그인한 사용자의 정보 저장</li>
          <li>Vercel: 앱 운영, 방문 통계</li>
          <li>OpenRouter: AI 분석을 켰을 때 글과 질문을 AI로 전달</li>
        </ul>
        <p>접속할 때 IP 주소와 브라우저 정보가 Google과 Vercel에 전달될 수 있어요. 글은 광고에 쓰지 않아요.</p>

        <h2>보관과 삭제</h2>
        <p>로그인해서 저장한 정보는 직접 지울 때까지 보관해요.</p>
        <ul>
          <li>이야기: 이야기 목록의 &lsquo;이야기 삭제&rsquo;로 제목, 글, 별자리를 한 번에 지워요. 하나 남은 이야기는 삭제할 수 없어요.</li>
          <li>글과 직접 고른 별 종류: 일지의 &lsquo;모두 지우기&rsquo;로 지워요.</li>
          <li>별자리: 별자리 목록에서 하나씩 지워요.</li>
          <li>계정 정보 전체: 계정 팝업의 &lsquo;계정 삭제&rsquo;로 한 번에 지워요. 바로 지워지고 되돌릴 수 없어요.</li>
        </ul>
        <p>다른 기기의 브라우저에 남아 있는 글은 그 기기에서 &lsquo;모두 지우기&rsquo;로 지워 주세요.</p>

        <h2>문의</h2>
        <p>
          <a href={ISSUES_URL}>GitHub Issues</a>에 남겨 주세요. 누구나 볼 수 있는 곳이니 글 내용이나 연락처는 적지 마세요.
        </p>
      </article>
    </main>
  );
}
