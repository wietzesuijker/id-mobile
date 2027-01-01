const { withMainApplication } = require('expo/config-plugins');

// OkHttp sends a request again by itself when a reused connection drops, which could post a name twice.
// It never does so for a body that says it can be written only once.
const KOTLIN = `    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder(this).addInterceptor { chain ->
        val request = chain.request()
        val body = request.body
        chain.proceed(if (body == null) request else request.newBuilder().method(request.method, object : RequestBody() {
          override fun contentType() = body.contentType()
          override fun contentLength() = body.contentLength()
          override fun writeTo(sink: BufferedSink) = body.writeTo(sink)
          override fun isOneShot() = true
        }).build())
      }.build()
    }
`;
const IMPORTS = `import com.facebook.react.modules.network.OkHttpClientProvider
import okhttp3.RequestBody
import okio.BufferedSink
`;

const before = (source, anchor, added) => {
  if (source.split(anchor).length !== 2) throw new Error(`MainApplication.kt should have "${anchor.trim()}" once`);
  return source.replace(anchor, () => added + anchor);
};

module.exports = (config) =>
  withMainApplication(config, (c) => {
    c.modResults.contents = before(
      before(c.modResults.contents, 'import expo.modules.ApplicationLifecycleDispatcher\n', IMPORTS),
      '    loadReactNative(this)\n', KOTLIN,
    );
    return c;
  });
