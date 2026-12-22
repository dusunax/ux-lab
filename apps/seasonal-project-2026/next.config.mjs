/** @type {import('next').NextConfig} */
const nextConfig = {
  // lib/의 바닐라 모듈은 한 번만 시작하도록 짜여 있다. 개발 모드의 effect 두 번 실행을 끈다.
  reactStrictMode: false,
};

export default nextConfig;
