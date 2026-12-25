// 개인정보처리방침. Google 로그인을 공개하려면 이 주소가 필요하다.
// 저장하는 값이나 글을 보내는 곳이 바뀌면이 글과 시행일도 함께 고친다.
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
        <p className="privacy-date">2026년 12월 26일부터 적용돼요.</p>

        <h2>로그인하지 않았을 때</h2>
        <p>글과 별자리는 지금 쓰는 브라우저에만 저장돼요.</p>

        <h2>로그인했을 때 저장하는 정보</h2>
        <p>다른 기기에서도 글을 이어 쓸 수 있게 아래 정보를 저장해요.</p>
        <ul>
          <li>Google 계정을 구분하는 고유 번호</li>
          <li>유저네임과 가입한 시각</li>
          <li>쓴 글과 글에서 뽑은 낱말, 낱말 사이의 관계</li>
          <li>이름 지은 별자리</li>
          <li>글과 별자리를 마지막으로 저장한 시각</li>
        </ul>
        <p>Google 계정의 이메일, 이름, 사진은 받지 않아요. 로그인 상태는 쿠키에 최대 30일 동안 남아요.</p>
        <p>운영자는 저장소를 관리하면서 저장된 글을 볼 수 있어요. 민감한 내용은 적지 않는 것이 좋아요.</p>

        <h2>AI 분석을 켰을 때</h2>
        <p>AI 분석은 기본으로 꺼져 있어요. 로그인한 뒤 계정 팝업에서 직접 켜면 아래처럼 처리해요.</p>
        <ul>
          <li>글을 문장으로 나눠 OpenRouter에 보내고, OpenRouter가 AI 제공처에 전달해요. 제공처는 요청마다 다를 수 있고 해외에 있을 수 있어요. 계정 번호와 유저네임은 보내지 않아요.</li>
          <li>답을 만든 뒤 글을 보관하지 않는 제공처만 쓰도록 요청해요. 다만 아동 성착취물로 의심되는 내용은 OpenRouter가 검토와 신고를 위해 보관할 수 있어요.</li>
          <li>AI 분석을 켠 시각, 마지막으로 쓴 날짜와 그날 보낸 문장 수, 문장별 분석 결과를 계정에 저장해요.</li>
        </ul>
        <p>끄면 글을 더 보내지 않고 저장된 분석 결과도 지워요. 이미 보낸 글은 되돌릴 수 없어요.</p>
        <p>
          서비스 운영을 위해 AI를 쓴 사람 수, 하루 한도에 닿은 사람 수, 요청·실패 횟수, 문장·글자·토큰 수, 걸린 시간을 하루 합계로 남겨요.
          계정 번호나 글은 적지 않지만, 쓴 사람이 적은 날에는 한 사람의 사용량일 수 있어요. 이 합계는 계정을 삭제해도 남아요.
        </p>

        <h2>이용하는 외부 서비스</h2>
        <ul>
          <li>Google: 로그인, 글꼴</li>
          <li>Neo4j AuraDB: 로그인한 사용자의 정보 저장</li>
          <li>Vercel: 앱 운영, 방문 통계</li>
          <li>OpenRouter: AI 분석을 켠 사용자의 글 분석</li>
        </ul>
        <p>접속할 때 IP 주소와 브라우저 정보가 Google과 Vercel에 전달될 수 있어요. 글은 광고에 쓰지 않아요.</p>

        <h2>보관과 삭제</h2>
        <p>로그인해서 저장한 정보는 직접 지울 때까지 보관해요.</p>
        <ul>
          <li>글: 일지의 &lsquo;모두 지우기&rsquo;로 지워요.</li>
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
