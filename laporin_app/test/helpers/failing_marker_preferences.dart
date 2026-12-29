import 'package:shared_preferences/shared_preferences.dart';

/// Delegasi SharedPreferences yang dapat membuat setBool mengembalikan false
/// tanpa menulis perubahan, untuk menguji kegagalan penanda penghapusan token.
class FailingMarkerPreferences implements SharedPreferences {
  final SharedPreferences _inner;
  bool failSetBool;

  FailingMarkerPreferences(this._inner, {this.failSetBool = true});

  @override
  bool? getBool(String key) => _inner.getBool(key);

  @override
  String? getString(String key) => _inner.getString(key);

  @override
  Future<bool> setBool(String key, bool value) async {
    if (failSetBool) return false;
    return _inner.setBool(key, value);
  }

  @override
  Future<bool> remove(String key) => _inner.remove(key);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Delegasi yang menghapus cache SharedPreferences lalu mengembalikan false,
/// mensimulasikan penyimpanan yang gagal menulis penghapusan secara permanen.
class FailingRemovePreferences implements SharedPreferences {
  final SharedPreferences _inner;
  final Set<String> failRemoveKeys;

  FailingRemovePreferences(this._inner, {required Set<String> failRemoveKeys})
      : failRemoveKeys = {...failRemoveKeys};

  @override
  bool? getBool(String key) => _inner.getBool(key);

  @override
  String? getString(String key) => _inner.getString(key);

  @override
  Future<bool> setBool(String key, bool value) => _inner.setBool(key, value);

  @override
  Future<bool> remove(String key) async {
    final removed = await _inner.remove(key);
    if (failRemoveKeys.contains(key)) return false;
    return removed;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
