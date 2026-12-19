/// Build flavors (docs-mobile/02 section 7). `staging` installs next to `prod`.
enum AppFlavor { staging, prod }

/// Values injected at build time with `--dart-define-from-file=env/<flavor>.json`.
/// Everything here is public: the anon key ships in every client, service_role never does.
class AppConfig {
  const AppConfig({
    required this.flavor,
    required this.supabaseUrl,
    required this.supabaseAnonKey,
    required this.edgeBaseUrl,
  });

  factory AppConfig.fromEnvironment(AppFlavor flavor) => AppConfig(
    flavor: flavor,
    supabaseUrl: const String.fromEnvironment('SUPABASE_URL'),
    supabaseAnonKey: const String.fromEnvironment('SUPABASE_ANON_KEY'),
    edgeBaseUrl: const String.fromEnvironment('EDGE_BASE_URL'),
  );

  final AppFlavor flavor;
  final String supabaseUrl;
  final String supabaseAnonKey;
  final String edgeBaseUrl;

  bool get isConfigured => supabaseUrl.isNotEmpty && supabaseAnonKey.isNotEmpty;
  bool get hasEdge => edgeBaseUrl.isNotEmpty;
  bool get isStaging => flavor == AppFlavor.staging;
}
