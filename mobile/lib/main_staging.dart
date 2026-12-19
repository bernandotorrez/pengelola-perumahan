import 'app/bootstrap.dart';
import 'core/config/app_config.dart';

Future<void> main() => bootstrap(AppConfig.fromEnvironment(AppFlavor.staging));
