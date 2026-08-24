import { readFile, writeFile } from 'node:fs/promises';

const root = '/app';

async function replaceOnce(path, before, after) {
  const source = await readFile(path, 'utf8');
  const occurrences = source.split(before).length - 1;
  if (occurrences !== 1) {
    throw new Error(`Expected exactly one OAuth patch target in ${path}, found ${occurrences}`);
  }
  await writeFile(path, source.replace(before, after));
}

const controller = `${root}/apps/backend/src/api/routes/no.auth.integrations.controller.ts`;

await replaceOnce(
  controller,
  `      } catch (err) {
        if (err instanceof NotEnoughScopes) {`,
  `      } catch (err: unknown) {
        const authError = err instanceof Error ? err : new Error(String(err));
        console.error('Social integration authentication failed', {
          integration,
          name: authError.name,
          message: authError.message,
          stack: authError.stack,
        });

        if (err instanceof NotEnoughScopes) {`,
);

const instagram = `${root}/libraries/nestjs-libraries/src/integrations/social/instagram.standalone.provider.ts`;

await replaceOnce(
  instagram,
  `    'instagram_business_basic',
    'instagram_business_content_publish',`,
  `    'instagram_business_basic',
    'instagram_business_manage_messages',
    'instagram_business_content_publish',`,
);

await replaceOnce(
  instagram,
  `    'instagram_business_manage_messages',
    'instagram_business_content_publish',
    'instagram_business_manage_comments',`,
  `    'instagram_business_manage_messages',
    'instagram_business_manage_comments',
    'instagram_business_content_publish',`,
);

await replaceOnce(
  instagram,
  `https://www.instagram.com/oauth/authorize?enable_fb_login=0&client_id=\${`,
  `https://www.instagram.com/oauth/authorize?force_reauth=true&client_id=\${`,
);

await replaceOnce(
  instagram,
  `const instagramProvider = new InstagramProvider();`,
  `const instagramProvider = new InstagramProvider();

function instagramRedirectUri(): string {
  const frontendUrl = String(process.env.FRONTEND_URL ?? '').replace(/\\/+$/, '');
  const publicUrl = frontendUrl.includes('https')
    ? frontendUrl
    : \`https://redirectmeto.com/\${frontendUrl}\`;
  return \`\${publicUrl}/integrations/social/instagram-standalone\`;
}

async function fetchInstagramJson(
  url: string,
  init: RequestInit | undefined,
  stage: string
): Promise<any> {
  const response = await fetch(url, init);
  const text = await response.text();
  let payload: any;

  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      \`Instagram \${stage} failed (HTTP \${response.status}): invalid JSON response\`
    );
  }

  if (!response.ok || payload?.error || payload?.error_type) {
    const apiError = payload?.error ?? payload;
    const code = apiError?.code ?? payload?.code;
    const type = apiError?.type ?? payload?.error_type;
    const message =
      apiError?.message ?? payload?.error_message ?? 'Unknown Instagram API error';
    const metadata = [
      \`HTTP \${response.status}\`,
      code === undefined ? undefined : \`code \${String(code)}\`,
      type === undefined ? undefined : \`type \${String(type)}\`,
    ]
      .filter(Boolean)
      .join(', ');

    throw new Error(\`Instagram \${stage} failed (\${metadata}): \${message}\`);
  }

  return payload;
}`,
);

await replaceOnce(
  instagram,
  `    const state = makeId(6);
    return {`,
  `    const state = makeId(6);
    const redirectUri = instagramRedirectUri();
    return {`,
);

await replaceOnce(
  instagram,
  `&redirect_uri=\${encodeURIComponent(
          \`\${
            process?.env.FRONTEND_URL?.indexOf('https') == -1
              ? \`https://redirectmeto.com/\${process?.env.FRONTEND_URL}\`
              : \`\${process?.env.FRONTEND_URL}\`
          }/integrations/social/instagram-standalone\`
        )}&response_type=code`,
  `&redirect_uri=\${redirectUri}&response_type=code`,
);

await replaceOnce(
  instagram,
  `      codeVerifier: makeId(10),
      state,`,
  `      // Bind the exact authorization redirect URI to this OAuth state. The
      // token exchange must use the byte-for-byte identical value.
      codeVerifier: redirectUri,
      state,`,
);

await replaceOnce(
  instagram,
  `    formData.append(
      'redirect_uri',
      \`\${
        process?.env.FRONTEND_URL?.indexOf('https') == -1
          ? \`https://redirectmeto.com/\${process?.env.FRONTEND_URL}\`
          : \`\${process?.env.FRONTEND_URL}\`
      }/integrations/social/instagram-standalone\`
    );`,
  `    formData.append('redirect_uri', params.codeVerifier);`,
);

await replaceOnce(
  instagram,
  `    const getAccessToken = await (
      await fetch('https://api.instagram.com/oauth/access_token', {
        method: 'POST',
        body: formData,
      })
    ).json();`,
  `    const getAccessToken = await fetchInstagramJson(
      'https://api.instagram.com/oauth/access_token',
      {
        method: 'POST',
        body: formData,
      },
      'authorization-code exchange'
    );`,
);

await replaceOnce(
  instagram,
  `    const { access_token, expires_in, ...all } = await (
      await fetch(
        'https://graph.instagram.com/access_token' +
          '?grant_type=ig_exchange_token' +
          \`&client_id=\${process.env.INSTAGRAM_APP_ID}\` +
          \`&client_secret=\${process.env.INSTAGRAM_APP_SECRET}\` +
          \`&access_token=\${getAccessToken.access_token}\`
      )
    ).json();`,
  `    const { access_token } = await fetchInstagramJson(
      'https://graph.instagram.com/access_token' +
        '?grant_type=ig_exchange_token' +
        \`&client_id=\${process.env.INSTAGRAM_APP_ID}\` +
        \`&client_secret=\${process.env.INSTAGRAM_APP_SECRET}\` +
        \`&access_token=\${getAccessToken.access_token}\`,
      undefined,
      'long-lived token exchange'
    );`,
);

await replaceOnce(
  instagram,
  `    const { user_id, name, username, profile_picture_url } = await (
      await fetch(
        \`https://graph.instagram.com/v21.0/me?fields=user_id,username,name,profile_picture_url&access_token=\${access_token}\`
      )
    ).json();`,
  `    const { user_id, name, username, profile_picture_url } =
      await fetchInstagramJson(
        \`https://graph.instagram.com/v21.0/me?fields=user_id,username,name,profile_picture_url&access_token=\${access_token}\`,
        undefined,
        'profile lookup'
      );`,
);

const compiledController = `${root}/apps/backend/dist/apps/backend/src/api/routes/no.auth.integrations.controller.js`;

await replaceOnce(
  compiledController,
  `            catch (err) {
                if (err instanceof social_abstract_1.NotEnoughScopes) {`,
  `            catch (err) {
                const authError = err instanceof Error ? err : new Error(String(err));
                console.error('Social integration authentication failed', {
                    integration,
                    name: authError.name,
                    message: authError.message,
                    stack: authError.stack,
                });
                if (err instanceof social_abstract_1.NotEnoughScopes) {`,
);

const compiledInstagram = `${root}/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/instagram.standalone.provider.js`;

await replaceOnce(
  compiledInstagram,
  `            'instagram_business_basic',
            'instagram_business_content_publish',`,
  `            'instagram_business_basic',
            'instagram_business_manage_messages',
            'instagram_business_content_publish',`,
);

await replaceOnce(
  compiledInstagram,
  `            'instagram_business_manage_messages',
            'instagram_business_content_publish',
            'instagram_business_manage_comments',`,
  `            'instagram_business_manage_messages',
            'instagram_business_manage_comments',
            'instagram_business_content_publish',`,
);

await replaceOnce(
  compiledInstagram,
  `https://www.instagram.com/oauth/authorize?enable_fb_login=0&client_id=\${process.env.INSTAGRAM_APP_ID}`,
  `https://www.instagram.com/oauth/authorize?force_reauth=true&client_id=\${process.env.INSTAGRAM_APP_ID}`,
);

await replaceOnce(
  compiledInstagram,
  `const instagramProvider = new instagram_provider_1.InstagramProvider();`,
  `const instagramProvider = new instagram_provider_1.InstagramProvider();
function instagramRedirectUri() {
    const frontendUrl = String(process.env.FRONTEND_URL ?? '').replace(/\\/+$/, '');
    const publicUrl = frontendUrl.includes('https')
        ? frontendUrl
        : \`https://redirectmeto.com/\${frontendUrl}\`;
    return \`\${publicUrl}/integrations/social/instagram-standalone\`;
}
async function fetchInstagramJson(url, init, stage) {
    const response = await fetch(url, init);
    const text = await response.text();
    let payload;
    try {
        payload = text ? JSON.parse(text) : {};
    }
    catch {
        throw new Error(\`Instagram \${stage} failed (HTTP \${response.status}): invalid JSON response\`);
    }
    if (!response.ok || payload?.error || payload?.error_type) {
        const apiError = payload?.error ?? payload;
        const code = apiError?.code ?? payload?.code;
        const type = apiError?.type ?? payload?.error_type;
        const message = apiError?.message ?? payload?.error_message ?? 'Unknown Instagram API error';
        const metadata = [
            \`HTTP \${response.status}\`,
            code === undefined ? undefined : \`code \${String(code)}\`,
            type === undefined ? undefined : \`type \${String(type)}\`,
        ].filter(Boolean).join(', ');
        throw new Error(\`Instagram \${stage} failed (\${metadata}): \${message}\`);
    }
    return payload;
}`,
);

await replaceOnce(
  compiledInstagram,
  `        const state = (0, make_is_1.makeId)(6);
        return {`,
  `        const state = (0, make_is_1.makeId)(6);
        const redirectUri = instagramRedirectUri();
        return {`,
);

await replaceOnce(
  compiledInstagram,
  `&redirect_uri=\${encodeURIComponent(\`\${process?.env.FRONTEND_URL?.indexOf('https') == -1
                ? \`https://redirectmeto.com/\${process?.env.FRONTEND_URL}\`
                : \`\${process?.env.FRONTEND_URL}\`}/integrations/social/instagram-standalone\`)}&response_type=code`,
  `&redirect_uri=\${redirectUri}&response_type=code`,
);

await replaceOnce(
  compiledInstagram,
  `            codeVerifier: (0, make_is_1.makeId)(10),
            state,`,
  `            codeVerifier: redirectUri,
            state,`,
);

await replaceOnce(
  compiledInstagram,
  `        formData.append('redirect_uri', \`\${process?.env.FRONTEND_URL?.indexOf('https') == -1
            ? \`https://redirectmeto.com/\${process?.env.FRONTEND_URL}\`
            : \`\${process?.env.FRONTEND_URL}\`}/integrations/social/instagram-standalone\`);`,
  `        formData.append('redirect_uri', params.codeVerifier);`,
);

await replaceOnce(
  compiledInstagram,
  `        const getAccessToken = await (await fetch('https://api.instagram.com/oauth/access_token', {
            method: 'POST',
            body: formData,
        })).json();`,
  `        const getAccessToken = await fetchInstagramJson('https://api.instagram.com/oauth/access_token', {
            method: 'POST',
            body: formData,
        }, 'authorization-code exchange');`,
);

await replaceOnce(
  compiledInstagram,
  `        const { access_token, expires_in, ...all } = await (await fetch('https://graph.instagram.com/access_token' +
            '?grant_type=ig_exchange_token' +
            \`&client_id=\${process.env.INSTAGRAM_APP_ID}\` +
            \`&client_secret=\${process.env.INSTAGRAM_APP_SECRET}\` +
            \`&access_token=\${getAccessToken.access_token}\`)).json();`,
  `        const { access_token } = await fetchInstagramJson('https://graph.instagram.com/access_token' +
            '?grant_type=ig_exchange_token' +
            \`&client_id=\${process.env.INSTAGRAM_APP_ID}\` +
            \`&client_secret=\${process.env.INSTAGRAM_APP_SECRET}\` +
            \`&access_token=\${getAccessToken.access_token}\`, undefined, 'long-lived token exchange');`,
);

await replaceOnce(
  compiledInstagram,
  `        const { user_id, name, username, profile_picture_url } = await (await fetch(\`https://graph.instagram.com/v21.0/me?fields=user_id,username,name,profile_picture_url&access_token=\${access_token}\`)).json();`,
  `        const { user_id, name, username, profile_picture_url } = await fetchInstagramJson(\`https://graph.instagram.com/v21.0/me?fields=user_id,username,name,profile_picture_url&access_token=\${access_token}\`, undefined, 'profile lookup');`,
);
