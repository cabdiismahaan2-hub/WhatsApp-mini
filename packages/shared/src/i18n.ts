import type { SupportedLanguage } from './types.ts';

export interface TranslationStrings {
  appName: string;
  tagline: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  getStarted: string;
  login: string;
  register: string;
  forgotPassword: string;
  logout: string;
  email: string;
  password: string;
  confirmPassword: string;
  fullName: string;
  username: string;
  phoneNumber: string;
  bio: string;
  chats: string;
  status: string;
  calls: string;
  contacts: string;
  settings: string;
  search: string;
  searchPlaceholder: string;
  newConversation: string;
  newGroup: string;
  createGroup: string;
  groupName: string;
  groupDescription: string;
  groupDetails: string;
  members: string;
  addMember: string;
  removeMember: string;
  makeAdmin: string;
  removeAdmin: string;
  inviteLink: string;
  copyInviteLink: string;
  onlyAdminsCanSend: string;
  onlyAdminsCanEdit: string;
  typeMessage: string;
  send: string;
  reply: string;
  forward: string;
  edit: string;
  delete: string;
  react: string;
  archive: string;
  unarchive: string;
  archivedChats: string;
  mute: string;
  unmute: string;
  block: string;
  unblock: string;
  reportAbuse: string;
  online: string;
  offline: string;
  lastSeen: string;
  typing: string;
  voiceCall: string;
  videoCall: string;
  incomingCall: string;
  acceptCall: string;
  rejectCall: string;
  endCall: string;
  callHistory: string;
  noCallsYet: string;
  myStatus: string;
  addStatus: string;
  statusExpires24h: string;
  viewers: string;
  profile: string;
  saveChanges: string;
  language: string;
  appearance: string;
  lightMode: string;
  darkMode: string;
  privacy: string;
  notifications: string;
  deleteAccount: string;
  deleteAccountWarning: string;
  lastSeenPrivacy: string;
  profilePhotoPrivacy: string;
  statusPrivacy: string;
  readReceipts: string;
  everyone: string;
  myContacts: string;
  nobody: string;
  blockedUsers: string;
  newMessageNotif: string;
  groupNotif: string;
  callNotif: string;
  statusNotif: string;
  soundNotif: string;
  voiceMessage: string;
  attachFile: string;
  attachMedia: string;
  recordVoice: string;
  stopRecording: string;
  download: string;
  cancel: string;
  confirm: string;
  loading: string;
  noMessages: string;
  noChats: string;
  noResults: string;
  resetPasswordHint: string;
  sendResetLink: string;
  emailVerified: string;
  verifyEmailNotice: string;
  edited: string;
  deletedMessage: string;
  forwarded: string;
  replyingTo: string;
  leaveGroup: string;
  phoneOrEmail: string;
  searchByPhone: string;
  phoneSearchPlaceholder: string;
  phoneNotRegistered: string;
  enterPhoneToSearch: string;
  startChat: string;
  invalidPhone: string;
  testPhoneAuthNote: string;
  sending: string;
  sent: string;
  delivered: string;
  read: string;
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationStrings> = {
  so: {
    appName: 'Isku Xidhka Bulshada',
    tagline: 'Isgaarsiin degdeg ah, aamin ah, oo bulshada isku xidha.',
    welcomeTitle: 'Ku soo dhawoow Isku Xidhka Bulshada',
    welcomeSubtitle: 'La xidhiidh qoyskaaga, asxaabtaada, iyo kooxahaaga waqtiga dhabta ah.',
    getStarted: 'Bilow Hadda',
    login: 'Gal Akoonka',
    register: 'Isdiiwaangeli',
    forgotPassword: 'Ma ilowday erayga sirta ah?',
    logout: 'Ka Bax',
    email: 'Iimaylka',
    password: 'Erayga Sirta ah',
    confirmPassword: 'Xaqiiji Erayga Sirta ah',
    fullName: 'Magaca oo Buuxa',
    username: 'Magaca Isticmaalaha',
    phoneNumber: 'Lambarka Taleefanka',
    bio: 'Faahfaahin kooban',
    chats: 'Sheekada',
    status: 'Xaaladda',
    calls: 'Wicitaanada',
    contacts: 'Xidhiidhada',
    settings: 'Dejinta',
    search: 'Raadi',
    searchPlaceholder: 'Raadi fariimo, dad, ama kooxo...',
    newConversation: 'Sheeko Cusub',
    newGroup: 'Koox Cusub',
    createGroup: 'Abuur Koox',
    groupName: 'Magaca Kooxda',
    groupDescription: 'Sharaxaadda Kooxda',
    groupDetails: 'Faahfaahinta Kooxda',
    members: 'Xubnaha',
    addMember: 'Ku Dar Xubin',
    removeMember: 'Ka Saar',
    makeAdmin: 'Ka Dhig Maamule',
    removeAdmin: 'Ka Qaad Maamulka',
    inviteLink: 'Xidhiidhka Casuumaadda',
    copyInviteLink: 'Koobiyeey Xidhiidhka',
    onlyAdminsCanSend: 'Maamulayaasha kaliya ayaa fariin diri kara',
    onlyAdminsCanEdit: 'Maamulayaasha kaliya ayaa beddeli kara xogta kooxda',
    typeMessage: 'Qor fariin...',
    send: 'Dir',
    reply: 'Jawaab',
    forward: 'Gudbi',
    edit: 'Wax ka beddel',
    delete: 'Tirtir',
    react: 'Falcelin',
    archive: 'Kaydi',
    unarchive: 'Ka soo saar kaydka',
    archivedChats: 'Sheekooyinka Kaydsan',
    mute: 'Aamusi',
    unmute: 'Fur codka',
    block: 'Xannib',
    unblock: 'Ka qaad xannibaadda',
    reportAbuse: 'Ka warbixi xadgudub',
    online: 'Khadka ku jira',
    offline: 'Ma maqna',
    lastSeen: 'Markii u dambaysay',
    typing: 'wuu qorayaa...',
    voiceCall: 'Wicitaan Cod',
    videoCall: 'Wicitaan Muuqaal',
    incomingCall: 'Wicitaan soo socda',
    acceptCall: 'Qabo',
    rejectCall: 'Diid',
    endCall: 'Jooji',
    callHistory: 'Taariikhda Wicitaanada',
    noCallsYet: 'Weli wicitaano lama samayn.',
    myStatus: 'Xaaladdayda',
    addStatus: 'Ku dar Xaalad',
    statusExpires24h: 'Wuxuu dhacayaa 24 saac kadib',
    viewers: 'Daawadayaasha',
    profile: 'Xogta Shakhsiga',
    saveChanges: 'Kaydi Isbeddelada',
    language: 'Luqadda',
    appearance: 'Muuqaalka',
    lightMode: 'Habka Iftiinka',
    darkMode: 'Habka Madow',
    privacy: 'Asturnaanta',
    notifications: 'Ogeysiisyada',
    deleteAccount: 'Tirtir Akoonka',
    deleteAccountWarning: 'Tallaabadani waa mid joogto ah oo tirtiraysa akoonkaaga iyo xogtaada.',
    lastSeenPrivacy: 'Aragtida markii u dambaysay',
    profilePhotoPrivacy: 'Sawirka shakhsiga',
    statusPrivacy: 'Aragtida xaaladda',
    readReceipts: 'Calaamadaha akhriska',
    everyone: 'Qof walba',
    myContacts: 'Xidhiidhadayda',
    nobody: 'Cidna',
    blockedUsers: 'Dadka la xannibay',
    newMessageNotif: 'Fariimaha cusub',
    groupNotif: 'Ogeysiisyada kooxaha',
    callNotif: 'Wicitaanada soo gala',
    statusNotif: 'Cusboonaysiinta xaaladda',
    soundNotif: 'Codka ogeysiisyada',
    voiceMessage: 'Fariin Cod ah',
    attachFile: 'Ku lifaaq Fayl',
    attachMedia: 'Ku lifaaq Sawir/Muuqaal',
    recordVoice: 'Duub Cod',
    stopRecording: 'Jooji Duubista',
    download: 'Soo Deji',
    cancel: 'Jooji',
    confirm: 'Xaqiiji',
    loading: 'Waa la soo rarayaa...',
    noMessages: 'Weli fariimo ma jiraan. Bilow sheekada!',
    noChats: 'Weli sheekooyin ma jiraan.',
    noResults: 'Wax natiijo ah lama helin.',
    resetPasswordHint: 'Geli iimaylkaaga si aad u hesho xidhiidhka dib-u-dejinta.',
    sendResetLink: 'Dir Xidhiidhka',
    emailVerified: 'Iimaylka waa la xaqiijiyay',
    verifyEmailNotice: 'Fadlan ka xaqiiji iimaylkaaga sanduuqa fariimaha.',
    edited: 'la beddelay',
    deletedMessage: 'Fariintan waa la tirtiray',
    forwarded: 'La soo gudbiyay',
    replyingTo: 'Jawaab u ah',
    leaveGroup: 'Ka bax kooxda',
    phoneOrEmail: 'Lambarka taleefanka ama iimaylka',
    searchByPhone: 'Raadi lambar taleefan',
    phoneSearchPlaceholder: 'Geli lambarka taleefanka (tusaale +252615000001)',
    phoneNotRegistered: 'Lambarkan taleefanka lagama diiwaangelin app-ka.',
    enterPhoneToSearch: 'Geli lambarka taleefanka si aad u hesho qof diiwaangashan.',
    startChat: 'Bilow Sheeko',
    invalidPhone: 'Fadlan geli lambar caalami ah oo sax ah (tusaale +252615000001).',
    testPhoneAuthNote: 'Habka tijaabada: lambarada taleefanka laguma xaqiijiyo SMS. Diiwaangelintu waxay adeegsataa erayga sirta ah iyada oo aan SMS OTP la dirin.',
    sending: 'Waa la dirayaa...',
    sent: 'La diray',
    delivered: 'La gaarsiiyay',
    read: 'La akhriyay',
  },
  en: {
    appName: 'Isku Xidhka Bulshada',
    tagline: 'Fast, reliable community messaging built for connection.',
    welcomeTitle: 'Welcome to Isku Xidhka Bulshada',
    welcomeSubtitle: 'Connect with family, friends, and community groups in real time.',
    getStarted: 'Get Started',
    login: 'Sign In',
    register: 'Create Account',
    forgotPassword: 'Forgot Password?',
    logout: 'Sign Out',
    email: 'Email',
    password: 'Password',
    confirmPassword: 'Confirm Password',
    fullName: 'Full Name',
    username: 'Username',
    phoneNumber: 'Phone Number',
    bio: 'About / Bio',
    chats: 'Chats',
    status: 'Status',
    calls: 'Calls',
    contacts: 'Contacts',
    settings: 'Settings',
    search: 'Search',
    searchPlaceholder: 'Search messages, people, or groups...',
    newConversation: 'New Conversation',
    newGroup: 'New Group',
    createGroup: 'Create Group',
    groupName: 'Group Name',
    groupDescription: 'Group Description',
    groupDetails: 'Group Details',
    members: 'Members',
    addMember: 'Add Member',
    removeMember: 'Remove',
    makeAdmin: 'Make Admin',
    removeAdmin: 'Dismiss Admin',
    inviteLink: 'Invite Link',
    copyInviteLink: 'Copy Invite Link',
    onlyAdminsCanSend: 'Only admins can send messages',
    onlyAdminsCanEdit: 'Only admins can edit group info',
    typeMessage: 'Type a message...',
    send: 'Send',
    reply: 'Reply',
    forward: 'Forward',
    edit: 'Edit',
    delete: 'Delete',
    react: 'React',
    archive: 'Archive',
    unarchive: 'Unarchive',
    archivedChats: 'Archived Chats',
    mute: 'Mute',
    unmute: 'Unmute',
    block: 'Block',
    unblock: 'Unblock',
    reportAbuse: 'Report Abuse',
    online: 'Online',
    offline: 'Offline',
    lastSeen: 'Last seen',
    typing: 'typing...',
    voiceCall: 'Voice Call',
    videoCall: 'Video Call',
    incomingCall: 'Incoming Call',
    acceptCall: 'Accept',
    rejectCall: 'Decline',
    endCall: 'End Call',
    callHistory: 'Call History',
    noCallsYet: 'No calls recorded yet.',
    myStatus: 'My Status',
    addStatus: 'Add Status',
    statusExpires24h: 'Expires after 24 hours',
    viewers: 'Viewers',
    profile: 'Profile',
    saveChanges: 'Save Changes',
    language: 'Language',
    appearance: 'Appearance',
    lightMode: 'Light Mode',
    darkMode: 'Dark Mode',
    privacy: 'Privacy',
    notifications: 'Notifications',
    deleteAccount: 'Delete Account',
    deleteAccountWarning: 'This permanently removes your account and conversation memberships.',
    lastSeenPrivacy: 'Last seen visibility',
    profilePhotoPrivacy: 'Profile photo',
    statusPrivacy: 'Status visibility',
    readReceipts: 'Read receipts',
    everyone: 'Everyone',
    myContacts: 'Contacts',
    nobody: 'Nobody',
    blockedUsers: 'Blocked Users',
    newMessageNotif: 'New messages',
    groupNotif: 'Group notifications',
    callNotif: 'Incoming calls',
    statusNotif: 'Status updates',
    soundNotif: 'Notification sounds',
    voiceMessage: 'Voice message',
    attachFile: 'Attach File',
    attachMedia: 'Attach Photo/Video',
    recordVoice: 'Record Voice',
    stopRecording: 'Stop Recording',
    download: 'Download',
    cancel: 'Cancel',
    confirm: 'Confirm',
    loading: 'Loading...',
    noMessages: 'No messages yet. Start the conversation!',
    noChats: 'No conversations yet.',
    noResults: 'No matching results found.',
    resetPasswordHint: 'Enter your email to receive a password recovery link.',
    sendResetLink: 'Send Reset Link',
    emailVerified: 'Email verified',
    verifyEmailNotice: 'Please verify your email address from your inbox.',
    edited: 'edited',
    deletedMessage: 'This message was deleted',
    forwarded: 'Forwarded',
    replyingTo: 'Replying to',
    leaveGroup: 'Leave Group',
    phoneOrEmail: 'Phone number or email',
    searchByPhone: 'Find by phone number',
    phoneSearchPlaceholder: 'Enter phone number (e.g. +252615000001)',
    phoneNotRegistered: 'This phone number is not registered.',
    enterPhoneToSearch: 'Enter a phone number to find a registered user.',
    startChat: 'Start Chat',
    invalidPhone: 'Enter a valid international phone number (e.g. +252615000001).',
    testPhoneAuthNote: 'Test mode: phone numbers are not verified by SMS. Registration uses a password without paid SMS OTP.',
    sending: 'Sending...',
    sent: 'Sent',
    delivered: 'Delivered',
    read: 'Read',
  },
  ar: {
    appName: 'Isku Xidhka Bulshada',
    tagline: 'تواصل اجتماعي فوري وآمن يربط أفراد المجتمع.',
    welcomeTitle: 'مرحباً بك في Isku Xidhka Bulshada',
    welcomeSubtitle: 'تواصل مع العائلة والأصدقاء والمجموعات في الوقت الفعلي.',
    getStarted: 'ابدأ الآن',
    login: 'تسجيل الدخول',
    register: 'إنشاء حساب',
    forgotPassword: 'نسيت كلمة المرور؟',
    logout: 'تسجيل الخروج',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    confirmPassword: 'تأكيد كلمة المرور',
    fullName: 'الاسم الكامل',
    username: 'اسم المستخدم',
    phoneNumber: 'رقم الهاتف',
    bio: 'نبذة تعريفية',
    chats: 'المحادثات',
    status: 'الحالة',
    calls: 'المكالمات',
    contacts: 'جهات الاتصال',
    settings: 'الإعدادات',
    search: 'بحث',
    searchPlaceholder: 'ابحث في الرسائل أو الأشخاص أو المجموعات...',
    newConversation: 'محادثة جديدة',
    newGroup: 'مجموعة جديدة',
    createGroup: 'إنشاء مجموعة',
    groupName: 'اسم المجموعة',
    groupDescription: 'وصف المجموعة',
    groupDetails: 'تفاصيل المجموعة',
    members: 'الأعضاء',
    addMember: 'إضافة عضو',
    removeMember: 'إزالة',
    makeAdmin: 'تعيين كمسؤول',
    removeAdmin: 'إزالة الإشراف',
    inviteLink: 'رابط الدعوة',
    copyInviteLink: 'نسخ الرابط',
    onlyAdminsCanSend: 'المسؤولون فقط يمكنهم الإرسال',
    onlyAdminsCanEdit: 'المسؤولون فقط يمكنهم تعديل معلومات المجموعة',
    typeMessage: 'اكتب رسالة...',
    send: 'إرسال',
    reply: 'رد',
    forward: 'إعادة توجيه',
    edit: 'تعديل',
    delete: 'حذف',
    react: 'تفاعل',
    archive: 'أرشفة',
    unarchive: 'إلغاء الأرشفة',
    archivedChats: 'المحادثات المؤرشفة',
    mute: 'كتم الصوت',
    unmute: 'إلغاء الكتم',
    block: 'حظر',
    unblock: 'إلغاء الحظر',
    reportAbuse: 'الإبلاغ عن إساءة',
    online: 'متصل الآن',
    offline: 'غير متصل',
    lastSeen: 'آخر ظهور',
    typing: 'يكتب...',
    voiceCall: 'مكالمة صوتية',
    videoCall: 'مكالمة فيديو',
    incomingCall: 'مكالمة واردة',
    acceptCall: 'رد',
    rejectCall: 'رفض',
    endCall: 'إنهاء',
    callHistory: 'سجل المكالمات',
    noCallsYet: 'لا توجد مكالمات مسجلة بعد.',
    myStatus: 'حالتي',
    addStatus: 'إضافة حالة',
    statusExpires24h: 'تنتهي خلال 24 ساعة',
    viewers: 'المشاهدون',
    profile: 'الملف الشخصي',
    saveChanges: 'حفظ التغييرات',
    language: 'اللغة',
    appearance: 'المظهر',
    lightMode: 'الوضع الفاتح',
    darkMode: 'الوضع الداكن',
    privacy: 'الخصوصية',
    notifications: 'الإشعارات',
    deleteAccount: 'حذف الحساب',
    deleteAccountWarning: 'سيؤدي هذا الإجراء إلى حذف حسابك نهائياً.',
    lastSeenPrivacy: 'ظهور آخر اتصال',
    profilePhotoPrivacy: 'صورة الملف الشخصي',
    statusPrivacy: 'ظهور الحالة',
    readReceipts: 'مؤشرات القراءة',
    everyone: 'الجميع',
    myContacts: 'جهات الاتصال',
    nobody: 'لا أحد',
    blockedUsers: 'المحظورون',
    newMessageNotif: 'الرسائل الجديدة',
    groupNotif: 'إشعارات المجموعات',
    callNotif: 'المكالمات الواردة',
    statusNotif: 'تحديثات الحالة',
    soundNotif: 'أصوات الإشعارات',
    voiceMessage: 'رسالة صوتية',
    attachFile: 'إرفاق ملف',
    attachMedia: 'إرفاق صورة أو فيديو',
    recordVoice: 'تسجيل صوت',
    stopRecording: 'إيقاف التسجيل',
    download: 'تنزيل',
    cancel: 'إلغاء',
    confirm: 'تأكيد',
    loading: 'جارٍ التحميل...',
    noMessages: 'لا توجد رسائل بعد. ابدأ المحادثة!',
    noChats: 'لا توجد محادثات بعد.',
    noResults: 'لم يتم العثور على نتائج.',
    resetPasswordHint: 'أدخل بريدك الإلكتروني لتلقي رابط استعادة كلمة المرور.',
    sendResetLink: 'إرسال الرابط',
    emailVerified: 'تم التحقق من البريد',
    verifyEmailNotice: 'يرجى التحقق من بريدك الإلكتروني.',
    edited: 'تم التعديل',
    deletedMessage: 'تم حذف هذه الرسالة',
    forwarded: 'محوّلة',
    replyingTo: 'رد على',
    leaveGroup: 'مغادرة المجموعة',
    phoneOrEmail: 'رقم الهاتف أو البريد الإلكتروني',
    searchByPhone: 'البحث برقم الهاتف',
    phoneSearchPlaceholder: 'أدخل رقم الهاتف (مثال: +252615000001)',
    phoneNotRegistered: 'رقم الهاتف هذا غير مسجل.',
    enterPhoneToSearch: 'أدخل رقم الهاتف للعثور على مستخدم مسجل.',
    startChat: 'بدء المحادثة',
    invalidPhone: 'أدخل رقم هاتف دولي صحيح (مثال: +252615000001).',
    testPhoneAuthNote: 'وضع الاختبار: لا يتم التحقق من أرقام الهواتف عبر الرسائل النصية (SMS). يعتمد التسجيل على كلمة المرور دون رمز SMS مدفوع.',
    sending: 'جارٍ الإرسال...',
    sent: 'تم الإرسال',
    delivered: 'تم التوصيل',
    read: 'تمت القراءة',
  },
};

export function isRTL(lang: SupportedLanguage): boolean {
  return lang === 'ar';
}
