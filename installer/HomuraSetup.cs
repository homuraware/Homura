using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using Microsoft.Win32;

namespace HomuraInstaller
{
    public class Program
    {
        [STAThread]
        public static void Main(string[] args)
        {
            bool preview = false;
            string screenshotOut = null;
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], "--preview", StringComparison.OrdinalIgnoreCase))
                {
                    preview = true;
                }
                else if (string.Equals(args[i], "--screenshot", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    screenshotOut = args[++i];
                    preview = true;
                }
            }

            Application app = new Application();
            SetupWindow win = new SetupWindow(preview, screenshotOut);
            app.Run(win);
        }
    }

    public class SetupWindow : Window
    {
        private readonly bool _previewMode;
        private readonly string _screenshotOut;
        private bool _isStandardMode = true;
        private bool _isInstalling = false;
        private bool _isComplete = false;
        private string _installedExePath = null;

        private Border _cardStandard;
        private Border _cardPortable;
        private TextBox _pathBox;
        private CheckBox _chkDesktop;
        private CheckBox _chkLaunch;
        private Button _browseBtn;
        private Button _installBtn;
        private TextBlock _installBtnText;
        private TextBlock _statusText;
        private Border _progressTrack;
        private Border _progressFill;
        private StackPanel _optionsPanel;
        private Border _modePanel;

        private static Brush Hex(string hex)
        {
            Color c = (Color)ColorConverter.ConvertFromString(hex);
            SolidColorBrush b = new SolidColorBrush(c);
            b.Freeze();
            return b;
        }

        private static Color Col(string hex)
        {
            return (Color)ColorConverter.ConvertFromString(hex);
        }

        public SetupWindow(bool previewMode, string screenshotOut)
        {
            _previewMode = previewMode;
            _screenshotOut = screenshotOut;

            Title = "Homura Browser Setup";
            Width = 860;
            Height = 540;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            ResizeMode = ResizeMode.NoResize;

            BuildUi();
            ApplyModeSelection(true);

            if (!string.IsNullOrEmpty(_screenshotOut))
            {
                ContentRendered += delegate
                {
                    Dispatcher.BeginInvoke(new Action(delegate
                    {
                        CaptureScreenshot(_screenshotOut);
                        Application.Current.Shutdown(0);
                    }), System.Windows.Threading.DispatcherPriority.ApplicationIdle);
                };
            }
        }

        private void CaptureScreenshot(string outPath)
        {
            int w = (int)Math.Ceiling(ActualWidth);
            int h = (int)Math.Ceiling(ActualHeight);
            RenderTargetBitmap rtb = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32);
            rtb.Render(this);
            PngBitmapEncoder enc = new PngBitmapEncoder();
            enc.Frames.Add(BitmapFrame.Create(rtb));
            string dir = System.IO.Path.GetDirectoryName(outPath);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            using (FileStream fs = File.Create(outPath))
            {
                enc.Save(fs);
            }
        }

        private BitmapImage LoadEmbeddedLogo()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("HomuraLogo.png"))
                {
                    if (s == null) return null;
                    BitmapImage bmp = new BitmapImage();
                    bmp.BeginInit();
                    bmp.StreamSource = s;
                    bmp.CacheOption = BitmapCacheOption.OnLoad;
                    bmp.EndInit();
                    bmp.Freeze();
                    return bmp;
                }
            }
            catch
            {
                return null;
            }
        }

        private void BuildUi()
        {
            Border outer = new Border();
            outer.Margin = new Thickness(16);
            outer.CornerRadius = new CornerRadius(22);
            outer.Background = Hex("#110E1A");
            outer.BorderBrush = Hex("#2F2745");
            outer.BorderThickness = new Thickness(1.2);
            outer.Effect = new DropShadowEffect
            {
                Color = Col("#000000"),
                BlurRadius = 24,
                ShadowDepth = 6,
                Opacity = 0.65
            };
            outer.MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e)
            {
                if (e.ButtonState == MouseButtonState.Pressed)
                {
                    try { DragMove(); } catch { }
                }
            };

            Grid rootGrid = new Grid();
            rootGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(332) });
            rootGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            // LEFT PANEL: Tour-Inspired Diagonal Gradient Showcase
            Border leftPanel = new Border();
            leftPanel.CornerRadius = new CornerRadius(21, 0, 0, 21);
            leftPanel.ClipToBounds = true;
            LinearGradientBrush heroGrad = new LinearGradientBrush();
            heroGrad.StartPoint = new Point(0, 0);
            heroGrad.EndPoint = new Point(1, 1);
            heroGrad.GradientStops.Add(new GradientStop(Col("#FFF0E8"), 0.0));
            heroGrad.GradientStops.Add(new GradientStop(Col("#FF9A68"), 0.34));
            heroGrad.GradientStops.Add(new GradientStop(Col("#EA582A"), 0.62));
            heroGrad.GradientStops.Add(new GradientStop(Col("#B91C4A"), 0.88));
            heroGrad.GradientStops.Add(new GradientStop(Col("#581C87"), 1.0));
            leftPanel.Background = heroGrad;

            Grid leftOverlay = new Grid();
            leftOverlay.ClipToBounds = true;
            // Subtle crescent watermark ring inside clipped card
            Ellipse decoRing = new Ellipse();
            decoRing.Width = 210;
            decoRing.Height = 210;
            decoRing.HorizontalAlignment = HorizontalAlignment.Right;
            decoRing.VerticalAlignment = VerticalAlignment.Bottom;
            decoRing.Margin = new Thickness(0, 0, -55, -55);
            decoRing.Fill = new SolidColorBrush(Color.FromArgb(46, 20, 3, 36));
            leftOverlay.Children.Add(decoRing);

            StackPanel leftContent = new StackPanel();
            leftContent.Margin = new Thickness(28, 28, 24, 24);

            Border eyebrow = new Border();
            eyebrow.HorizontalAlignment = HorizontalAlignment.Left;
            eyebrow.CornerRadius = new CornerRadius(11);
            eyebrow.Padding = new Thickness(12, 5, 12, 5);
            eyebrow.Background = new SolidColorBrush(Color.FromArgb(215, 22, 4, 43));
            TextBlock eyebrowTxt = new TextBlock();
            eyebrowTxt.Text = "HOMURAWARE  ·  BETA INSTALLER";
            eyebrowTxt.FontSize = 10;
            eyebrowTxt.FontWeight = FontWeights.Bold;
            eyebrowTxt.Foreground = Hex("#FDE68A");
            eyebrow.Child = eyebrowTxt;
            leftContent.Children.Add(eyebrow);

            StackPanel brandRow = new StackPanel();
            brandRow.Orientation = Orientation.Horizontal;
            brandRow.Margin = new Thickness(0, 20, 0, 10);
            BitmapImage logoBmp = LoadEmbeddedLogo();
            if (logoBmp != null)
            {
                Image img = new Image();
                img.Source = logoBmp;
                img.Width = 48;
                img.Height = 48;
                RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
                img.Margin = new Thickness(0, 0, 12, 0);
                brandRow.Children.Add(img);
            }
            TextBlock brandTitle = new TextBlock();
            brandTitle.Text = "Homura";
            brandTitle.FontSize = 32;
            brandTitle.FontWeight = FontWeights.Bold;
            brandTitle.Foreground = Hex("#140324");
            brandTitle.VerticalAlignment = VerticalAlignment.Center;
            brandRow.Children.Add(brandTitle);
            leftContent.Children.Add(brandRow);

            TextBlock heroHeadline = new TextBlock();
            heroHeadline.Text = "Browse on Your\nOwn Terms.";
            heroHeadline.FontSize = 27;
            heroHeadline.FontWeight = FontWeights.ExtraBold;
            heroHeadline.LineHeight = 31;
            heroHeadline.Foreground = Hex("#140324");
            heroHeadline.Margin = new Thickness(0, 2, 0, 10);
            leftContent.Children.Add(heroHeadline);

            TextBlock heroSub = new TextBlock();
            heroSub.Text = "A lightweight Gecko fork built around gothic dark warmth, uninterrupted streaming, and zero invasive bloat.";
            heroSub.TextWrapping = TextWrapping.Wrap;
            heroSub.FontSize = 12.5;
            heroSub.LineHeight = 18;
            heroSub.Foreground = new SolidColorBrush(Color.FromArgb(228, 22, 4, 43));
            heroSub.Margin = new Thickness(0, 0, 0, 18);
            leftContent.Children.Add(heroSub);

            // Glass feature highlight box mimicking Tour card
            Border tourFeatureCard = new Border();
            tourFeatureCard.CornerRadius = new CornerRadius(14);
            tourFeatureCard.Padding = new Thickness(14, 12, 14, 12);
            tourFeatureCard.Background = new SolidColorBrush(Color.FromArgb(212, 17, 14, 26));
            tourFeatureCard.BorderBrush = new SolidColorBrush(Color.FromArgb(95, 255, 255, 255));
            tourFeatureCard.BorderThickness = new Thickness(1);
            StackPanel cardList = new StackPanel();
            string[] bullets = new string[]
            {
                "Zero telemetry, crash pings, or disk history",
                "Anti-AI Shield + verified uBlock Origin preloaded",
                "Thermal RAM Engine freezes idle tabs to 0 MB",
                "Split View, Theme Forge, Time Travel & Scorch Mode"
            };
            for (int i = 0; i < bullets.Length; i++)
            {
                StackPanel row = new StackPanel();
                row.Orientation = Orientation.Horizontal;
                row.Margin = new Thickness(0, i == 0 ? 0 : 6, 0, 0);
                Ellipse dot = new Ellipse();
                dot.Width = 6;
                dot.Height = 6;
                dot.Fill = Hex("#FB923C");
                dot.Margin = new Thickness(0, 5, 8, 0);
                dot.VerticalAlignment = VerticalAlignment.Top;
                TextBlock bt = new TextBlock();
                bt.Text = bullets[i];
                bt.FontSize = 11.5;
                bt.Foreground = Hex("#F5F0FA");
                bt.TextWrapping = TextWrapping.Wrap;
                bt.Width = 225;
                row.Children.Add(dot);
                row.Children.Add(bt);
                cardList.Children.Add(row);
            }
            tourFeatureCard.Child = cardList;
            leftContent.Children.Add(tourFeatureCard);

            // Bottom license strip
            TextBlock licenseFoot = new TextBlock();
            licenseFoot.Text = "MPL-2.0 Open Source  ·  Windows x64 Path-3 Build";
            licenseFoot.FontSize = 10.5;
            licenseFoot.FontWeight = FontWeights.SemiBold;
            licenseFoot.Foreground = new SolidColorBrush(Color.FromArgb(225, 255, 240, 232));
            licenseFoot.Margin = new Thickness(0, 18, 0, 0);
            leftContent.Children.Add(licenseFoot);

            leftOverlay.Children.Add(leftContent);
            leftPanel.Child = leftOverlay;
            Grid.SetColumn(leftPanel, 0);
            rootGrid.Children.Add(leftPanel);

            // RIGHT PANEL: Nightfall Obsidian Controls
            Grid rightPanel = new Grid();
            rightPanel.Margin = new Thickness(28, 20, 26, 22);
            Grid.SetColumn(rightPanel, 1);

            StackPanel mainStack = new StackPanel();

            // Window controls top bar
            Grid headerRow = new Grid();
            StackPanel headerLeft = new StackPanel();
            TextBlock stepLabel = new TextBlock();
            stepLabel.Text = "INSTALL DESTINATION & MODE";
            stepLabel.FontSize = 10.5;
            stepLabel.FontWeight = FontWeights.Bold;
            stepLabel.Foreground = Hex("#FB923C");
            TextBlock setupHeading = new TextBlock();
            setupHeading.Text = "Set Up Homura Browser";
            setupHeading.FontSize = 21;
            setupHeading.FontWeight = FontWeights.Bold;
            setupHeading.Foreground = Hex("#FAF7FF");
            setupHeading.Margin = new Thickness(0, 2, 0, 0);
            headerLeft.Children.Add(stepLabel);
            headerLeft.Children.Add(setupHeading);
            headerRow.Children.Add(headerLeft);

            StackPanel winBtns = new StackPanel();
            winBtns.Orientation = Orientation.Horizontal;
            winBtns.HorizontalAlignment = HorizontalAlignment.Right;
            winBtns.VerticalAlignment = VerticalAlignment.Top;
            Button minBtn = MakeChromeIconButton("—", delegate { WindowState = WindowState.Minimized; });
            minBtn.Margin = new Thickness(0, 0, 6, 0);
            Button closeBtn = MakeChromeIconButton("×", delegate { if (!_isInstalling) Close(); });
            winBtns.Children.Add(minBtn);
            winBtns.Children.Add(closeBtn);
            headerRow.Children.Add(winBtns);
            mainStack.Children.Add(headerRow);

            // Mode Cards
            Grid modesGrid = new Grid();
            modesGrid.Margin = new Thickness(0, 18, 0, 14);
            modesGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            modesGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(12) });
            modesGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            _cardStandard = MakeModeCard(
                "Standard Install",
                "Recommended",
                "Installs per-user (no UAC prompt) with Start Menu, Desktop shortcut & Windows Uninstall entry.",
                delegate { if (!_isInstalling && !_isComplete) ApplyModeSelection(true); }
            );
            Grid.SetColumn(_cardStandard, 0);
            modesGrid.Children.Add(_cardStandard);

            _cardPortable = MakeModeCard(
                "Portable Extract",
                "Zero Registry",
                "Unpacks self-contained homura\\ + data\\profile\\ to any folder or USB drive cleanly.",
                delegate { if (!_isInstalling && !_isComplete) ApplyModeSelection(false); }
            );
            Grid.SetColumn(_cardPortable, 2);
            modesGrid.Children.Add(_cardPortable);

            _modePanel = new Border();
            _modePanel.Child = modesGrid;
            mainStack.Children.Add(_modePanel);

            // Install Location Input Row
            _optionsPanel = new StackPanel();
            TextBlock pathLabel = new TextBlock();
            pathLabel.Text = "Install Directory";
            pathLabel.FontSize = 12;
            pathLabel.FontWeight = FontWeights.SemiBold;
            pathLabel.Foreground = Hex("#D7CFE6");
            pathLabel.Margin = new Thickness(0, 2, 0, 6);
            _optionsPanel.Children.Add(pathLabel);

            Grid pathRow = new Grid();
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            Border pathWrap = new Border();
            pathWrap.CornerRadius = new CornerRadius(10);
            pathWrap.Background = Hex("#191527");
            pathWrap.BorderBrush = Hex("#352D4D");
            pathWrap.BorderThickness = new Thickness(1);
            pathWrap.Padding = new Thickness(10, 7, 10, 7);
            _pathBox = new TextBox();
            _pathBox.Background = Brushes.Transparent;
            _pathBox.BorderThickness = new Thickness(0);
            _pathBox.Foreground = Hex("#F5F0FA");
            _pathBox.CaretBrush = Hex("#FB923C");
            _pathBox.FontSize = 11.5;
            pathWrap.Child = _pathBox;
            Grid.SetColumn(pathWrap, 0);
            pathRow.Children.Add(pathWrap);

            _browseBtn = new Button();
            _browseBtn.Content = "Browse...";
            _browseBtn.Padding = new Thickness(14, 7, 14, 7);
            _browseBtn.FontSize = 12.5;
            _browseBtn.FontWeight = FontWeights.SemiBold;
            _browseBtn.Foreground = Hex("#FAF7FF");
            _browseBtn.Background = Hex("#221C33");
            _browseBtn.BorderBrush = Hex("#3D3457");
            _browseBtn.BorderThickness = new Thickness(1);
            _browseBtn.Cursor = Cursors.Hand;
            _browseBtn.Style = MakeRoundedButtonStyle("#221C33", "#2E2646", 10);
            _browseBtn.Click += OnBrowseClicked;
            Grid.SetColumn(_browseBtn, 2);
            pathRow.Children.Add(_browseBtn);
            _optionsPanel.Children.Add(pathRow);

            // Checkboxes
            _chkDesktop = MakeCheckBox("Create Desktop shortcut", true);
            _chkDesktop.Margin = new Thickness(0, 14, 0, 6);
            _optionsPanel.Children.Add(_chkDesktop);

            _chkLaunch = MakeCheckBox("Launch Homura Browser after installation", true);
            _chkLaunch.Margin = new Thickness(0, 2, 0, 0);
            _optionsPanel.Children.Add(_chkLaunch);

            mainStack.Children.Add(_optionsPanel);

            // Progress Bar + Status
            StackPanel progressArea = new StackPanel();
            progressArea.VerticalAlignment = VerticalAlignment.Bottom;
            progressArea.Margin = new Thickness(0, 20, 0, 0);

            _statusText = new TextBlock();
            _statusText.Text = "Ready — zero telemetry, no background update services will be installed.";
            _statusText.FontSize = 11.5;
            _statusText.Foreground = Hex("#A99EC0");
            _statusText.TextTrimming = TextTrimming.CharacterEllipsis;
            _statusText.Margin = new Thickness(0, 0, 0, 8);
            progressArea.Children.Add(_statusText);

            _progressTrack = new Border();
            _progressTrack.Height = 8;
            _progressTrack.CornerRadius = new CornerRadius(4);
            _progressTrack.Background = Hex("#1D182C");
            _progressTrack.ClipToBounds = true;
            _progressFill = new Border();
            _progressFill.HorizontalAlignment = HorizontalAlignment.Left;
            _progressFill.Width = 0;
            _progressFill.Height = 8;
            _progressFill.CornerRadius = new CornerRadius(4);
            LinearGradientBrush barGrad = new LinearGradientBrush(Col("#EA582A"), Col("#EC4899"), 0);
            _progressFill.Background = barGrad;
            _progressTrack.Child = _progressFill;
            progressArea.Children.Add(_progressTrack);

            // Bottom Action Bar
            Grid footerBar = new Grid();
            footerBar.Margin = new Thickness(0, 16, 0, 0);

            TextBlock legalLink = new TextBlock();
            legalLink.Text = "github.com/homuraware/Homura";
            legalLink.FontSize = 11.5;
            legalLink.Foreground = Hex("#8C80A6");
            legalLink.VerticalAlignment = VerticalAlignment.Center;
            legalLink.Cursor = Cursors.Hand;
            legalLink.MouseLeftButtonUp += delegate
            {
                try { Process.Start("https://github.com/homuraware/Homura"); } catch { }
            };
            footerBar.Children.Add(legalLink);

            _installBtn = new Button();
            _installBtn.HorizontalAlignment = HorizontalAlignment.Right;
            _installBtn.Cursor = Cursors.Hand;
            _installBtn.Padding = new Thickness(24, 10, 24, 10);
            _installBtnText = new TextBlock();
            _installBtnText.Text = _previewMode ? "Preview Install UI" : "Install Homura  →";
            _installBtnText.FontSize = 13.5;
            _installBtnText.FontWeight = FontWeights.Bold;
            _installBtnText.Foreground = Brushes.White;
            _installBtn.Content = _installBtnText;
            _installBtn.Style = MakeGradientPrimaryStyle();
            _installBtn.Click += OnPrimaryButtonClick;
            footerBar.Children.Add(_installBtn);

            progressArea.Children.Add(footerBar);

            rightPanel.Children.Add(mainStack);
            progressArea.VerticalAlignment = VerticalAlignment.Bottom;
            rightPanel.Children.Add(progressArea);

            rootGrid.Children.Add(rightPanel);
            outer.Child = rootGrid;
            Content = outer;
        }

        private Button MakeChromeIconButton(string glyph, RoutedEventHandler onClick)
        {
            Button btn = new Button();
            btn.Content = glyph;
            btn.Width = 28;
            btn.Height = 28;
            btn.FontSize = 14;
            btn.Foreground = Hex("#C9BFE0");
            btn.Cursor = Cursors.Hand;
            btn.Style = MakeRoundedButtonStyle("#1C172B", "#2C2442", 8);
            btn.Click += onClick;
            return btn;
        }

        private Style MakeRoundedButtonStyle(string normalBg, string hoverBg, double radius)
        {
            Style st = new Style(typeof(Button));
            ControlTemplate tpl = new ControlTemplate(typeof(Button));
            FrameworkElementFactory bd = new FrameworkElementFactory(typeof(Border));
            bd.Name = "bd";
            bd.SetValue(Border.BackgroundProperty, Hex(normalBg));
            bd.SetValue(Border.BorderBrushProperty, Hex("#382F52"));
            bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(radius));
            bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Button.PaddingProperty));
            FrameworkElementFactory cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            tpl.VisualTree = bd;
            Trigger hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            hover.Setters.Add(new Setter(Border.BackgroundProperty, Hex(hoverBg), "bd"));
            tpl.Triggers.Add(hover);
            st.Setters.Add(new Setter(Control.TemplateProperty, tpl));
            return st;
        }

        private Style MakeGradientPrimaryStyle()
        {
            Style st = new Style(typeof(Button));
            ControlTemplate tpl = new ControlTemplate(typeof(Button));
            FrameworkElementFactory bd = new FrameworkElementFactory(typeof(Border));
            bd.Name = "pbd";
            LinearGradientBrush g = new LinearGradientBrush(Col("#EA582A"), Col("#E11D48"), 0);
            bd.SetValue(Border.BackgroundProperty, g);
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(19));
            bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Button.PaddingProperty));
            FrameworkElementFactory cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            tpl.VisualTree = bd;

            LinearGradientBrush gHover = new LinearGradientBrush(Col("#F97316"), Col("#F43F5E"), 0);
            Trigger hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            hover.Setters.Add(new Setter(Border.BackgroundProperty, gHover, "pbd"));
            tpl.Triggers.Add(hover);

            Trigger dis = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
            dis.Setters.Add(new Setter(UIElement.OpacityProperty, 0.55, "pbd"));
            tpl.Triggers.Add(dis);

            st.Setters.Add(new Setter(Control.TemplateProperty, tpl));
            return st;
        }

        private Border MakeModeCard(string title, string badge, string desc, Action onSelect)
        {
            Border card = new Border();
            card.CornerRadius = new CornerRadius(14);
            card.Padding = new Thickness(14, 12, 14, 12);
            card.Background = Hex("#171324");
            card.BorderBrush = Hex("#2F2745");
            card.BorderThickness = new Thickness(1.5);
            card.Cursor = Cursors.Hand;
            card.MouseLeftButtonUp += delegate { onSelect(); };

            StackPanel sp = new StackPanel();
            DockPanel top = new DockPanel();
            Border pill = new Border();
            pill.CornerRadius = new CornerRadius(8);
            pill.Padding = new Thickness(7, 2, 7, 2);
            pill.Background = Hex("#27203B");
            DockPanel.SetDock(pill, Dock.Right);
            TextBlock ptxt = new TextBlock();
            ptxt.Text = badge;
            ptxt.FontSize = 9.5;
            ptxt.FontWeight = FontWeights.Bold;
            ptxt.Foreground = Hex("#FDBA74");
            pill.Child = ptxt;
            top.Children.Add(pill);

            TextBlock t = new TextBlock();
            t.Text = title;
            t.FontSize = 13;
            t.FontWeight = FontWeights.Bold;
            t.Foreground = Hex("#FAF7FF");
            top.Children.Add(t);
            sp.Children.Add(top);

            TextBlock d = new TextBlock();
            d.Text = desc;
            d.FontSize = 11;
            d.LineHeight = 15.5;
            d.TextWrapping = TextWrapping.Wrap;
            d.Foreground = Hex("#A99EC0");
            d.Margin = new Thickness(0, 6, 0, 0);
            sp.Children.Add(d);

            card.Child = sp;
            return card;
        }

        private CheckBox MakeCheckBox(string label, bool isChecked)
        {
            CheckBox cb = new CheckBox();
            cb.Content = label;
            cb.IsChecked = isChecked;
            cb.Foreground = Hex("#EAE3F5");
            cb.FontSize = 12.5;
            cb.Cursor = Cursors.Hand;

            Style st = new Style(typeof(CheckBox));
            ControlTemplate tpl = new ControlTemplate(typeof(CheckBox));
            FrameworkElementFactory row = new FrameworkElementFactory(typeof(StackPanel));
            row.SetValue(StackPanel.OrientationProperty, Orientation.Horizontal);

            FrameworkElementFactory box = new FrameworkElementFactory(typeof(Border));
            box.Name = "chkBox";
            box.SetValue(Border.WidthProperty, 17.0);
            box.SetValue(Border.HeightProperty, 17.0);
            box.SetValue(Border.CornerRadiusProperty, new CornerRadius(5));
            box.SetValue(Border.BackgroundProperty, Hex("#191527"));
            box.SetValue(Border.BorderBrushProperty, Hex("#473D63"));
            box.SetValue(Border.BorderThicknessProperty, new Thickness(1.3));
            box.SetValue(Border.MarginProperty, new Thickness(0, 0, 9, 0));
            box.SetValue(Border.VerticalAlignmentProperty, VerticalAlignment.Center);

            FrameworkElementFactory mark = new FrameworkElementFactory(typeof(TextBlock));
            mark.Name = "chkMark";
            mark.SetValue(TextBlock.TextProperty, "✓");
            mark.SetValue(TextBlock.ForegroundProperty, Brushes.White);
            mark.SetValue(TextBlock.FontSizeProperty, 11.0);
            mark.SetValue(TextBlock.FontWeightProperty, FontWeights.Bold);
            mark.SetValue(TextBlock.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            mark.SetValue(TextBlock.VerticalAlignmentProperty, VerticalAlignment.Center);
            mark.SetValue(UIElement.VisibilityProperty, Visibility.Collapsed);
            box.AppendChild(mark);

            FrameworkElementFactory cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            row.AppendChild(box);
            row.AppendChild(cp);
            tpl.VisualTree = row;

            Trigger checkedTrig = new Trigger { Property = CheckBox.IsCheckedProperty, Value = true };
            checkedTrig.Setters.Add(new Setter(Border.BackgroundProperty, Hex("#EA582A"), "chkBox"));
            checkedTrig.Setters.Add(new Setter(Border.BorderBrushProperty, Hex("#FB923C"), "chkBox"));
            checkedTrig.Setters.Add(new Setter(UIElement.VisibilityProperty, Visibility.Visible, "chkMark"));
            tpl.Triggers.Add(checkedTrig);

            st.Setters.Add(new Setter(Control.TemplateProperty, tpl));
            cb.Style = st;
            return cb;
        }

        private void ApplyModeSelection(bool standard)
        {
            _isStandardMode = standard;
            _cardStandard.BorderBrush = standard ? Hex("#EA582A") : Hex("#2F2745");
            _cardStandard.Background = standard ? Hex("#1E1629") : Hex("#151220");
            _cardPortable.BorderBrush = !standard ? Hex("#EA582A") : Hex("#2F2745");
            _cardPortable.Background = !standard ? Hex("#1E1629") : Hex("#151220");

            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            _pathBox.Text = standard
                ? System.IO.Path.Combine(localApp, "HomuraWare", "Homura")
                : System.IO.Path.Combine(desktop, "Homura-Portable");
            _chkDesktop.IsChecked = standard;
        }

        private void OnBrowseClicked(object sender, RoutedEventArgs e)
        {
            // Shell32 folder dialog via COM or OpenFileDialog fallback with zero extra WinForms assembly dependency
            OpenFileDialog dlg = new OpenFileDialog();
            dlg.Title = "Select destination folder for Homura";
            dlg.CheckFileExists = false;
            dlg.CheckPathExists = true;
            dlg.FileName = "Install-Here";
            dlg.ValidateNames = false;
            if (Directory.Exists(_pathBox.Text)) dlg.InitialDirectory = _pathBox.Text;
            if (dlg.ShowDialog(this) == true)
            {
                string folder = System.IO.Path.GetDirectoryName(dlg.FileName);
                if (!string.IsNullOrEmpty(folder))
                {
                    _pathBox.Text = folder;
                }
            }
        }

        private async void OnPrimaryButtonClick(object sender, RoutedEventArgs e)
        {
            if (_isComplete)
            {
                LaunchInstalledBrowser();
                Close();
                return;
            }
            if (_previewMode)
            {
                await RunSimulatedProgressAsync();
                return;
            }
            await RunRealInstallAsync();
        }

        private async Task RunSimulatedProgressAsync()
        {
            _isInstalling = true;
            _installBtn.IsEnabled = false;
            _browseBtn.IsEnabled = false;
            string[] stages = new string[]
            {
                "Preview: unpacking Gecko engine...",
                "Preview: staging verified uBlock Origin...",
                "Preview: configuring shortcuts & privacy defaults..."
            };
            for (int i = 0; i < stages.Length; i++)
            {
                _statusText.Text = stages[i];
                SetProgress((i + 1) * 0.33);
                await Task.Delay(350);
            }
            _statusText.Text = "Preview complete! Ready for packaged payload.";
            _isInstalling = false;
            _installBtn.IsEnabled = true;
            _browseBtn.IsEnabled = true;
        }

        private void SetProgress(double ratio)
        {
            double fullW = _progressTrack.ActualWidth > 0 ? _progressTrack.ActualWidth : 450.0;
            _progressFill.Width = Math.Max(0, Math.Min(1.0, ratio)) * fullW;
        }

        private async Task RunRealInstallAsync()
        {
            string targetDir = (_pathBox.Text ?? "").Trim();
            if (string.IsNullOrEmpty(targetDir))
            {
                MessageBox.Show(this, "Please select an installation directory.", "Homura Setup", MessageBoxButton.OK, MessageBoxImage.Warning);
                return;
            }

            _isInstalling = true;
            _installBtn.IsEnabled = false;
            _browseBtn.IsEnabled = false;
            _pathBox.IsEnabled = false;
            _chkDesktop.IsEnabled = false;
            bool createDesktop = _chkDesktop.IsChecked == true;
            bool launchAfter = _chkLaunch.IsChecked == true;
            bool standard = _isStandardMode;

            try
            {
                _statusText.Text = "Checking embedded Homura Browser package...";
                SetProgress(0.08);

                string exePath = await Task.Run(delegate
                {
                    Assembly asm = Assembly.GetExecutingAssembly();
                    using (Stream payloadStream = asm.GetManifestResourceStream("HomuraPayload.zip"))
                    {
                        if (payloadStream == null)
                        {
                            throw new InvalidOperationException("No embedded HomuraPayload.zip resource found inside installer executable.");
                        }

                        Directory.CreateDirectory(targetDir);
                        using (ZipArchive archive = new ZipArchive(payloadStream, ZipArchiveMode.Read))
                        {
                            int total = Math.Max(1, archive.Entries.Count);
                            int count = 0;
                            string fullTargetRoot = System.IO.Path.GetFullPath(targetDir).TrimEnd(System.IO.Path.DirectorySeparatorChar) + System.IO.Path.DirectorySeparatorChar;

                            foreach (ZipArchiveEntry entry in archive.Entries)
                            {
                                count++;
                                string rel = entry.FullName.Replace('/', System.IO.Path.DirectorySeparatorChar);
                                string dest = System.IO.Path.GetFullPath(System.IO.Path.Combine(targetDir, rel));
                                if (!dest.StartsWith(fullTargetRoot, StringComparison.OrdinalIgnoreCase))
                                {
                                    throw new IOException("Blocked unsafe path in archive: " + entry.FullName);
                                }

                                if (string.IsNullOrEmpty(entry.Name))
                                {
                                    Directory.CreateDirectory(dest);
                                }
                                else
                                {
                                    string parent = System.IO.Path.GetDirectoryName(dest);
                                    if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                                    entry.ExtractToFile(dest, true);
                                }

                                if (count % 12 == 0 || count == total)
                                {
                                    double pct = 0.10 + (0.78 * ((double)count / total));
                                    Dispatcher.Invoke(new Action(delegate
                                    {
                                        SetProgress(pct);
                                        _statusText.Text = string.Format("Extracting files ({0}/{1})...", count, total);
                                    }));
                                }
                            }
                        }
                    }

                    string appExe = System.IO.Path.Combine(targetDir, "homura", "homura.exe");
                    if (!File.Exists(appExe)) appExe = System.IO.Path.Combine(targetDir, "homura.exe");
                    if (!File.Exists(appExe)) throw new FileNotFoundException("homura.exe missing after extraction", appExe);

                    // Ensure Gecko rebuilds startupCache cleanly if upgrading over an existing install
                    try
                    {
                        string browserSubdir = System.IO.Path.Combine(System.IO.Path.GetDirectoryName(appExe), "browser");
                        if (Directory.Exists(browserSubdir))
                        {
                            File.WriteAllText(System.IO.Path.Combine(browserSubdir, ".purgecaches"), "1", Encoding.ASCII);
                        }
                    }
                    catch { }

                    Dispatcher.Invoke(new Action(delegate
                    {
                        SetProgress(0.92);
                        _statusText.Text = "Configuring shortcuts & Homura uninstall entry...";
                    }));

                    string profileDir = System.IO.Path.Combine(targetDir, "data", "profile");
                    Directory.CreateDirectory(profileDir);

                    string iconPath = System.IO.Path.Combine(System.IO.Path.GetDirectoryName(appExe), "homura.ico");
                    string iconArg = File.Exists(iconPath) ? iconPath : appExe;
                    string launchArgs = standard ? "" : string.Format("--no-remote --profile \"{0}\"", profileDir);

                    if (standard)
                    {
                        string startPrograms = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                        CreateShortcut(System.IO.Path.Combine(startPrograms, "Homura Browser.lnk"), appExe, "", System.IO.Path.GetDirectoryName(appExe), iconArg, "Homura Browser by HomuraWare");
                        WriteStandardUninstaller(targetDir, appExe, iconArg);
                    }
                    if (createDesktop)
                    {
                        string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                        string lnkName = standard ? "Homura Browser.lnk" : "Homura Portable.lnk";
                        CreateShortcut(System.IO.Path.Combine(desktop, lnkName), appExe, launchArgs, System.IO.Path.GetDirectoryName(appExe), iconArg, "Launch Homura Browser");
                    }

                    return appExe;
                });

                _installedExePath = exePath;
                _isComplete = true;
                SetProgress(1.0);
                _statusText.Text = "Installation complete — Homura Browser is ready.";
                _installBtnText.Text = "Open Homura Now  →";
                _installBtn.IsEnabled = true;

                if (launchAfter)
                {
                    LaunchInstalledBrowser();
                    Close();
                }
            }
            catch (Exception ex)
            {
                _statusText.Text = "Install failed: " + ex.Message;
                _installBtn.IsEnabled = true;
                _browseBtn.IsEnabled = true;
                _pathBox.IsEnabled = true;
                _chkDesktop.IsEnabled = true;
                MessageBox.Show(this, ex.ToString(), "Homura Setup Error", MessageBoxButton.OK, MessageBoxImage.Error);
            }
            finally
            {
                _isInstalling = false;
            }
        }

        private void LaunchInstalledBrowser()
        {
            if (string.IsNullOrEmpty(_installedExePath) || !File.Exists(_installedExePath)) return;
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = _installedExePath;
            psi.WorkingDirectory = System.IO.Path.GetDirectoryName(_installedExePath);
            if (!_isStandardMode)
            {
                string prof = System.IO.Path.Combine(_pathBox.Text.Trim(), "data", "profile");
                psi.Arguments = string.Format("--no-remote --profile \"{0}\"", prof);
            }
            Process.Start(psi);
        }

        private static void CreateShortcut(string shortcutPath, string targetExe, string args, string workDir, string iconPath, string description)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            try
            {
                object lnk = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
                Type lnkType = lnk.GetType();
                lnkType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { targetExe });
                lnkType.InvokeMember("Arguments", BindingFlags.SetProperty, null, lnk, new object[] { args ?? "" });
                lnkType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { workDir ?? "" });
                lnkType.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { description ?? "" });
                if (!string.IsNullOrEmpty(iconPath))
                {
                    lnkType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { iconPath + ",0" });
                }
                lnkType.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
            }
            finally
            {
                Marshal.FinalReleaseComObject(shell);
            }
        }

        private static void WriteStandardUninstaller(string installRoot, string appExe, string iconArg)
        {
            string uninstBat = System.IO.Path.Combine(installRoot, "uninstall-homura.bat");
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("@echo off");
            sb.AppendLine("taskkill /F /IM homura.exe >nul 2>&1");
            sb.AppendLine("del /F /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Homura Browser.lnk\" >nul 2>&1");
            sb.AppendLine("del /F /Q \"%USERPROFILE%\\Desktop\\Homura Browser.lnk\" >nul 2>&1");
            sb.AppendLine("reg delete \"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\HomuraBrowser\" /f >nul 2>&1");
            sb.AppendLine("start /b \"\" cmd /c \"timeout /t 2 >nul & rmdir /S /Q \\\"" + installRoot + "\\\"\"");
            File.WriteAllText(uninstBat, sb.ToString(), Encoding.ASCII);

            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\HomuraBrowser"))
            {
                if (key != null)
                {
                    key.SetValue("DisplayName", "Homura Browser (Beta)");
                    key.SetValue("Publisher", "HomuraWare");
                    key.SetValue("DisplayVersion", "0.9.0-beta.1");
                    key.SetValue("DisplayIcon", iconArg);
                    key.SetValue("InstallLocation", installRoot);
                    key.SetValue("UninstallString", "\"" + uninstBat + "\"");
                    key.SetValue("URLInfoAbout", "https://github.com/homuraware/Homura");
                    key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                    key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                }
            }
        }
    }
}
