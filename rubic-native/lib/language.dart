/// The app setting overrides the phone language. Fresh installs start in English.
abstract final class RubicLanguage {
  static String current = 'en';
  static String normalize(String? value) => value == 'vi' ? 'vi' : 'en';
  static String? audioName(String? base) =>
      base == null || current == 'vi' ? base : 'en-$base';
}

String tx(String vi, String en) => RubicLanguage.current == 'vi' ? vi : en;
