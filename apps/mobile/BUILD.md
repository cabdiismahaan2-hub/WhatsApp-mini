# Android test APK

The repository workflow `.github/workflows/android-apk.yml` builds a release APK on pushes to `main` that touch the mobile app, and supports manual runs from GitHub Actions.

After a successful run:
1. Open the repository's **Actions** tab.
2. Select **Build Android APK** and open the latest successful run.
3. Under **Artifacts**, download `isku-xidhka-bulshada-android-apk`.
4. Extract the ZIP and install the APK on an Android phone.

The workflow uses the production Railway API and Supabase project URL. For Supabase-backed mobile features, configure the repository Actions variable `EXPO_PUBLIC_SUPABASE_ANON_KEY` with the Supabase publishable key. Do not use the service-role/secret key in a mobile build.


The APK build uses the Android SDK already installed on the GitHub-hosted runner and accepts SDK licenses non-interactively.
