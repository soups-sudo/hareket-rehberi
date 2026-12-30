// Generates data/body-m.json and data/body-f.json: skinned human meshes with per-vertex muscle weights.
// Axes: +Y up, +Z forward, +X the character's left. Units are metres.
// Only the left half is modelled and stored; the viewer mirrors it.
//
// The figure is a signed distance field built from three kinds of shapes:
//   Loft  - a limb or torso described by cross sections along an axis (gives the silhouette)
//   Prim  - a capsule with a belly, used for muscles, bones and fingers (gives the relief)
//   Ball  - an ellipsoid, used for the head
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Threading.Tasks;

public struct V
{
    public double x, y, z;
    public V(double x, double y, double z) { this.x = x; this.y = y; this.z = z; }
    public static V operator +(V a, V b) { return new V(a.x + b.x, a.y + b.y, a.z + b.z); }
    public static V operator -(V a, V b) { return new V(a.x - b.x, a.y - b.y, a.z - b.z); }
    public static V operator *(V a, double s) { return new V(a.x * s, a.y * s, a.z * s); }
    public static double Dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
    public static V Cross(V a, V b) { return new V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
    public double Len() { return Math.Sqrt(x * x + y * y + z * z); }
    public V Norm() { double l = Len(); return l < 1e-12 ? new V(0, 1, 0) : this * (1 / l); }
}

public abstract class Shape
{
    public double k = 0.01;     // blend width with what is already there
    public int muscle = -1;     // -1 = plain skin
    public int chain;           // 0 torso, 1 head, 2 arm, 3 leg
    public int op;              // 0 add, 1 carve
    public bool hair;
    public abstract double Dist(V p);
}

public class Prim : Shape
{
    public V a, b, n = new V(0, 0, 1), side;
    public double r0, rm, r1, f = 1;
    public override double Dist(V p)
    {
        V ab = b - a;
        double l2 = V.Dot(ab, ab), t = l2 < 1e-12 ? 0 : V.Dot(p - a, ab) / l2;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        V q = p - (a + ab * t);
        double r = r0 * (1 - t) * (1 - 2 * t) + 4 * rm * t * (1 - t) + r1 * t * (2 * t - 1);
        if (f != 1)
        {
            double c = V.Dot(q, n);
            q = q + n * (c * (1 / f - 1));
            double len = q.Len(), cn = len < 1e-9 ? 0 : Math.Abs(c / f) / len;
            return (len - r) * (1 + (f - 1) * cn);
        }
        return q.Len() - r;
    }
}

public class Ball : Shape
{
    public V c, r; public double tilt;   // tilt: degrees around X
    public override double Dist(V p)
    {
        V q = p - c;
        if (tilt != 0) { double a = tilt * Math.PI / 180, s = Math.Sin(a), o = Math.Cos(a); q = new V(q.x, q.y * o + q.z * s, q.z * o - q.y * s); }
        double e = Math.Sqrt(q.x * q.x / (r.x * r.x) + q.y * q.y / (r.y * r.y) + q.z * q.z / (r.z * r.z));
        double g = Math.Sqrt(q.x * q.x / Math.Pow(r.x, 4) + q.y * q.y / Math.Pow(r.y, 4) + q.z * q.z / Math.Pow(r.z, 4));
        return g < 1e-9 ? -Math.Min(r.x, Math.Min(r.y, r.z)) : e * (e - 1) / g;
    }
}

public class Loft : Shape
{
    public V a, ax, u, w; public double n = 2.3;
    public double[][] st;   // station: along, +u, -u, +w, -w
    double Get(int c, double s)
    {
        int i = 0, last = st.Length - 1;
        while (i < last - 1 && st[i + 1][0] < s) i++;
        double x0 = st[i][0], x1 = st[i + 1][0], h = x1 - x0, t = (s - x0) / h, y0 = st[i][c], y1 = st[i + 1][c];
        double m0 = i > 0 ? (y1 - st[i - 1][c]) / (x1 - st[i - 1][0]) : (y1 - y0) / h;
        double m1 = i < last - 1 ? (st[i + 2][c] - y0) / (st[i + 2][0] - x0) : (y1 - y0) / h;
        double t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * m1;
    }
    double Radius(double s, double cu, double cw)
    {
        double l = Math.Sqrt(cu * cu + cw * cw);
        if (l < 1e-9) return Math.Min(Get(1, s), Get(3, s));
        double e = Math.Pow(Math.Pow(Math.Abs(cu) / Get(cu >= 0 ? 1 : 2, s), n) + Math.Pow(Math.Abs(cw) / Get(cw >= 0 ? 3 : 4, s), n), 1 / n);
        return l / e;
    }
    public override double Dist(V p)
    {
        V r = p - a; double s0 = st[0][0], s1 = st[st.Length - 1][0], s = V.Dot(r, ax), sc = Math.Max(s0, Math.Min(s1, s));
        double cu = V.Dot(r, u), cw = V.Dot(r, w), d = Math.Sqrt(cu * cu + cw * cw) - Radius(sc, cu, cw), c = Math.Max(s - s1, s0 - s);
        return d <= 0 || c <= 0 ? Math.Max(d, c) : Math.Sqrt(d * d + c * c);
    }
    /// Point on the surface. deg 0 = +w, 90 = +u, 180 = -w. "off" moves it out (or in, if negative).
    public V At(double s, double deg, double off)
    {
        double t = deg * Math.PI / 180, cu = Math.Sin(t), cw = Math.Cos(t), r = Radius(s, cu, cw) + off;
        return a + ax * s + u * (cu * r) + w * (cw * r);
    }
    public V Out(double deg) { double t = deg * Math.PI / 180; return u * Math.Sin(t) + w * Math.Cos(t); }
}

public static class BodyGen
{
    static readonly string[] Muscles = { "chest", "shoulders", "rear_shoulders", "biceps", "triceps", "forearms", "traps", "lats", "lower_back", "abs", "obliques", "glutes", "quads", "hamstrings", "adductors", "calves" };
    static readonly string[] BoneNames = { "pelvis", "spine", "chest", "neck", "head", "clav", "uarm0", "uarm1", "farm0", "farm1", "hand", "fing1", "fing2", "thigh", "shin", "foot", "toe" };

    static bool fem;
    static V S;                                                  // shoulder joint
    static readonly V D = new V(0.766, -0.643, 0);               // rest arm direction
    static readonly V U = new V(0.643, 0.766, 0);                // outer side of the arm
    const double UARM = 0.29, FARM = 0.26, PALM = 0.092, FING = 0.043;
    static readonly V H = new V(0.095, 0.93, 0), KN = new V(0.105, 0.50, 0.005), A = new V(0.105, 0.085, -0.012), BALL = new V(0.112, 0.03, 0.11);

    static List<Shape> skin, mus;
    static List<Shape> all;
    static Loft torso, leg, arm;
    static int chain;

    static V v(double x, double y, double z) { return new V(x, y, z); }
    static double G(double male, double female) { return fem ? female : male; }

    static T Put<T>(T s, double k) where T : Shape { s.k = k; s.chain = chain; (s.muscle >= 0 ? mus : skin).Add(s); return s; }
    static Prim P(string muscle, V a, V b, double r0, double rm, double r1, double k)
    {
        Prim p = new Prim(); p.a = a; p.b = b; p.r0 = r0; p.rm = rm; p.r1 = r1; p.muscle = muscle == null ? -1 : Array.IndexOf(Muscles, muscle);
        return Put(p, k);
    }
    static Prim Flat(Prim p, double f, V n) { p.f = f; p.n = n.Norm(); return p; }
    static Ball B(V c, V r, double k) { Ball b = new Ball(); b.c = c; b.r = r; return Put(b, k); }
    static Loft Lo(V a, V ax, V u, V w, double n, double k, double[][] st) { Loft l = new Loft(); l.a = a; l.ax = ax; l.u = u; l.w = w; l.n = n; l.st = st; return Put(l, k); }

    /// A muscle that runs over a loft between two surface points; it stands out by "lift" at its belly.
    static Prim On(Loft l, string muscle, double s0, double d0, double s1, double d1, double r0, double rm, double r1, double lift, double f, double k)
    {
        if (fem) { lift *= 0.55; k *= 1.7; }
        double sink = lift - rm * f;
        V a = l.At(s0, d0, Math.Min(sink, -r0 * f * 0.6)), b = l.At(s1, d1, Math.Min(sink, -r1 * f * 0.6));
        // Keep the middle of the belly on the surface although the axis is a straight chord.
        V mid = l.At((s0 + s1) / 2, (d0 + d1) / 2, sink), push = mid - (a + b) * 0.5;
        Prim p = Flat(P(muscle, a + push * 0.6, b + push * 0.6, r0, rm, r1, k), f, l.Out((d0 + d1) / 2));
        return p;
    }
    static V Arm(double s, double outward, double fwd) { return S + D * s + U * outward + new V(0, 0, fwd); }

    static double[] R(params double[] a) { return a; }

    static void Build()
    {
        skin = new List<Shape>(); mus = new List<Shape>();
        S = new V(G(0.187, 0.170), 1.452, -0.012);
        V X = v(1, 0, 0), Y = v(0, 1, 0), Z = v(0, 0, 1), O = v(0, 0, 0);
        double q = G(1, 0.8);   // limb thickness

        // --- torso: height, half width, half width, front, back
        chain = 0;
        double[][] tm = {
            R(0.84, .118, .118, .066, .080), R(0.88, .148, .148, .080, .092), R(0.93, .161, .161, .088, .096), R(0.98, .158, .158, .092, .090),
            R(1.03, .148, .148, .092, .080), R(1.08, .138, .138, .090, .073), R(1.13, .134, .134, .090, .074), R(1.18, .137, .137, .093, .082),
            R(1.23, .144, .144, .098, .092), R(1.28, .150, .150, .102, .100), R(1.33, .153, .153, .100, .105), R(1.38, .146, .146, .088, .104),
            R(1.42, .128, .128, .070, .097), R(1.455, .098, .098, .050, .083), R(1.49, .066, .066, .042, .068) };
        double[][] tf = {
            R(0.84, .122, .122, .064, .084), R(0.88, .154, .154, .076, .098), R(0.93, .168, .168, .084, .102), R(0.98, .163, .163, .087, .094),
            R(1.03, .145, .145, .084, .078), R(1.08, .126, .126, .078, .067), R(1.13, .117, .117, .075, .065), R(1.18, .119, .119, .076, .071),
            R(1.23, .126, .126, .080, .080), R(1.28, .131, .131, .084, .087), R(1.33, .133, .133, .084, .091), R(1.38, .127, .127, .074, .089),
            R(1.42, .112, .112, .059, .083), R(1.455, .084, .084, .044, .071), R(1.49, .055, .055, .038, .058) };
        torso = Lo(O, Y, X, Z, 2.3, 0.02, fem ? tf : tm);
        // neck
        P(null, v(0, 1.45, -0.026), v(0, 1.60, -0.010), G(.062, .050), G(.056, .0445), G(.057, .046), 0.03);
        P(null, v(0.014, 1.474, 0.034), v(0.050, 1.622, -0.012), G(.010, .008), G(.0135, .010), G(.013, .010), 0.012);   // sternomastoid
        if (!fem) P(null, v(0, 1.560, 0.034), v(0, 1.530, 0.035), .009, .010, .008, 0.020);                             // larynx
        P(null, v(.010, 1.515, -.026), v(S.x - .060, 1.458, -.022), G(.050, .040), G(.046, .038), G(.036, .029), 0.03);    // slope from neck to shoulder
        P(null, v(0.016, 1.464, 0.042), v(S.x - 0.030, 1.482, 0.000), G(.0105, .009), G(.0095, .0085), .013, 0.014);     // collarbone
        P(null, v(S.x - 0.095, 1.435, 0.020), v(S.x - 0.012, 1.445, 0.004), .034, G(.038, .032), .034, 0.03);            // under the collarbone
        P(null, v(S.x - 0.050, 1.462, -0.020), v(S.x + 0.004, 1.466, -0.012), .026, G(.030, .024), G(.032, .025), 0.03);  // acromion
        P(null, v(.075, 1.415, -.060), v(S.x - .022, 1.400, -.040), .040, G(.044, .036), G(.040, .032), 0.04);             // behind the armpit

        // --- torso muscles
        V ins = v(S.x - 0.026, 1.412, 0.042);
        double cr = G(1, .82);
        double[][] pec = { R(1.420, 30, .026, .036, .018, .004), R(1.375, 25, .034, .043, .022, -.004), R(1.330, 26, .034, .043, .022, -.018) };
        if (!fem) foreach (double[] c in pec)
                Flat(P("chest", torso.At(c[0], c[1], -.012), v(ins.x, ins.y + c[5], ins.z), c[2], c[3], c[4], 0.014), .52, v(.32, .05, 1));
        else
        {
            foreach (double[] c in pec) Flat(P("chest", torso.At(c[0], c[1], -.014), v(ins.x, ins.y + c[5], ins.z - .004), c[2] * cr, c[3] * cr, c[4], 0.022), .50, v(.32, .05, 1));
            Ball br = new Ball(); br.c = v(.064, 1.322, .066); br.r = v(.056, .052, .048); br.muscle = 0; Put(br, 0.045);
        }
        double[] rows = { 1.246, 1.193, 1.140 };
        foreach (double y in rows) On(torso, "abs", y, 15, y - .002, 30, .026, .0290, .025, .0070, .50, 0.010);
        On(torso, "abs", 1.090, 20, 1.005, 17, .027, .031, .018, .0060, .55, 0.012);
        On(torso, "obliques", 1.225, 72, 1.050, 48, .016, .040, .014, .0070, .45, 0.016);
        On(torso, "obliques", 1.175, 98, 1.020, 72, .018, .040, .016, .0070, .45, 0.018);
        for (int i = 0; i < 3; i++) On(torso, null, 1.318 - i * .034, 72, 1.300 - i * .036, 54, .006, .0135, .005, .0028, .6, 0.014);   // serratus
        P("traps", v(0.022, 1.572, -0.036), v(S.x - 0.022, 1.483, -0.030), G(.020, .015), G(.031, .023), .017, 0.026);
        Flat(P("traps", v(0.030, 1.478, -0.074), v(S.x - 0.046, 1.458, -0.066), .034, G(.036, .030), .018, 0.024), .45, v(.2, .1, -1));
        On(torso, "traps", 1.425, 160, 1.215, 176, .046, .032, .003, .0060, .35, 0.026);
        On(torso, null, 1.400, 150, 1.350, 132, .030, .040, .022, .0055, .4, 0.020);    // shoulder blade
        Flat(P("lats", v(S.x - 0.034, 1.372, -0.050), torso.At(1.120, 160, -.010), .026, G(.058, .046), .012, 0.012), .48, v(.72, 0, -1));
        Flat(P("lats", v(S.x - 0.030, 1.360, -0.034), torso.At(1.165, 126, -.014), .024, G(.046, .034), .014, 0.012), .50, v(1, 0, -.55)).k *= 1.4;
        On(torso, "lower_back", 1.245, 160, 1.000, 162, .006, .025, .019, .0075, .65, 0.016);

        // --- arm: distance from the shoulder, outer, inner, front, back
        chain = 2;
        double[][] am = {
            R(.00, .044, .044, .044, .044), R(.06, .042, .045, .046, .048), R(.12, .039, .042, .047, .049), R(.18, .037, .039, .046, .045),
            R(.235, .033, .034, .036, .036), R(.28, .035, .035, .033, .034), R(.32, .038, .036, .038, .033), R(.36, .037, .035, .039, .032),
            R(.42, .031, .030, .034, .028), R(.48, .0235, .0245, .028, .025), R(.53, .0185, .0200, .0265, .0245), R(.56, .0175, .0185, .0270, .0250) };
        if (fem) foreach (double[] r in am) { double t = r[0] < .4 ? .79 : .84; for (int i = 1; i < 5; i++) r[i] *= t; }
        arm = Lo(S, D, U, Z, 2.1, 0.022, am);
        double g = fem ? .73 : 1;
        P("shoulders", v(S.x - .040, 1.470, .024), Arm(.152, .016 * g, .014 * g), .016, .044 * g, .010, 0.012);
        P("shoulders", v(S.x - .004, 1.474, -.006), Arm(.162, .024 * g, -.002), .026, .045 * g, .009, 0.010);
        P("rear_shoulders", v(S.x - .046, 1.460, -.052), Arm(.148, .012 * g, -.016 * g), .016, .041 * g, .009, 0.010);
        On(arm, "biceps", .078, -12, .262, 2, .012, .030 * g, .009, .0085, .8, 0.010);
        On(arm, null, .165, 72, .272, 48, .008, .018 * g, .009, .005, .8, 0.010);                 // brachialis
        On(arm, "triceps", .055, -158, .240, -172, .016, .031 * g, .010, .0085, .8, 0.010);
        On(arm, "triceps", .080, 132, .228, 150, .012, .028 * g, .009, .0075, .8, 0.009);
        On(arm, "forearms", .245, 48, .440, 12, .010, .025 * g, .007, .006, .8, 0.010);
        On(arm, "forearms", .300, -62, .465, -38, .012, .025 * g, .007, .006, .8, 0.010);
        On(arm, "forearms", .300, 128, .475, 128, .011, .023 * g, .007, .005, .8, 0.010);
        P(null, Arm(.288, 0, -.020 * q), Arm(.302, 0, -.022 * q), .010, .011, .010, 0.030);         // elbow
        P(null, Arm(.520, .009 * q, -.014 * q), Arm(.534, .009 * q, -.014 * q), .008, .009, .008, 0.016);
        // hand
        double wr = UARM + FARM, hq = G(1, .87);
        double[][] pm = { R(-.040, .0060, .0070, .0100, .0100), R(-.014, .0140, .0150, .0230, .0215), R(.018, .0140, .0175, .031, .030), R(.050, .0130, .0165, .0385, .0365), R(.078, .0118, .0135, .0405, .0385), R(.094, .0095, .0105, .0385, .0365) };
        foreach (double[] r in pm) for (int i = 1; i < 5; i++) r[i] *= hq;
        Lo(S + D * wr, D, U, Z, 2.7, 0.010, pm);
        P(null, Arm(wr + .012, -.009, .020 * hq), Arm(wr + .054, -.015, .040 * hq), .012 * hq, .0165 * hq, .0115 * hq, 0.012);
        P(null, Arm(wr + .016, -.010, -.018 * hq), Arm(wr + .062, -.010, -.028 * hq), .010 * hq, .013 * hq, .008 * hq, 0.012);
        P(null, Arm(wr + .052, -.015, .041 * hq), Arm(wr + .086, -.021, .058 * hq), .0112 * hq, .0100 * hq, .0098 * hq, 0.006);
        P(null, Arm(wr + .086, -.021, .058 * hq), Arm(wr + .112, -.024, .064 * hq), .0098 * hq, .0098 * hq, .0074 * hq, 0.003);
        double[] fz = { .0305, .0100, -.0108, -.0306 }, ft = { .0400, .0130, -.0140, -.0405 }, fs = { .086, .090, .087, .080 }, fl = { .074, .083, .077, .062 };
        for (int i = 0; i < 4; i++)
        {
            double r = (i == 3 ? .0080 : .0090) * hq, z0 = fz[i] * hq, z1 = ft[i] * hq, m = PALM + FING - .001;
            double zm = z0 + (z1 - z0) * (m - fs[i]) / fl[i];
            P(null, Arm(wr + fs[i] - .012, .002, z0), Arm(wr + m, .001, zm), r * 1.08, r * .93, r * 1.0, 0.0035);
            P(null, Arm(wr + m, .001, zm), Arm(wr + fs[i] + fl[i], -.001, z1), r * 1.0, r * .92, r * .80, 0.002);
        }

        // --- leg: height, outer, inner, front, back
        chain = 3;
        double[][] lm = {
            R(.06, .030, .030, .030, .040), R(.09, .030, .030, .029, .041), R(.13, .0275, .0275, .0275, .039), R(.18, .029, .030, .0285, .042), R(.24, .036, .038, .0315, .050),
            R(.30, .045, .046, .034, .061), R(.36, .050, .048, .037, .066), R(.42, .049, .045, .039, .060), R(.465, .0455, .0465, .0455, .051), R(.50, .049, .050, .051, .050),
            R(.53, .050, .052, .052, .051), R(.57, .054, .055, .057, .053), R(.64, .062, .063, .070, .060), R(.72, .071, .075, .083, .069), R(.80, .076, .084, .088, .077), R(.87, .075, .087, .086, .083), R(.92, .068, .080, .076, .080) };
        double[][] lf = {
            R(.06, .027, .027, .027, .036), R(.09, .027, .027, .026, .036), R(.13, .0238, .0238, .0245, .034), R(.18, .025, .026, .0255, .037), R(.24, .031, .033, .028, .044),
            R(.30, .039, .040, .030, .054), R(.36, .044, .042, .033, .059), R(.42, .043, .040, .035, .054), R(.465, .0405, .0415, .041, .046), R(.50, .0435, .045, .0455, .045),
            R(.53, .045, .047, .047, .046), R(.57, .049, .051, .052, .049), R(.64, .059, .062, .064, .057), R(.72, .070, .076, .077, .069), R(.80, .078, .086, .084, .080), R(.87, .081, .089, .083, .088), R(.92, .074, .082, .074, .084) };
        leg = Lo(v(.103, 0, 0), Y, X, Z, 2.15, 0.024, fem ? lf : lm);
        P("glutes", v(.074, .962, -.050), v(.098, .888, -.046), G(.058, .062), G(.074, .079), .052, 0.034);
        P("glutes", v(.104, 1.010, -.028), v(.132, .915, -.022), .024, G(.041, .040), .028, 0.036);
        On(leg, "quads", .868, 8, .580, 2, .018, .034, .012, .0085, .7, 0.010);
        On(leg, "quads", .838, 62, .566, 46, .018, .037, .015, .0085, .7, 0.010);
        On(leg, "quads", .712, -44, .546, -40, .010, .031, .019, .0095, .75, 0.010);
        On(leg, "adductors", .862, -78, .690, -88, .022, .036, .012, .005, .7, 0.012);
        On(leg, null, .860, -30, .600, -72, .010, .013, .010, .004, .8, 0.010);                    // sartorius
        On(leg, "hamstrings", .845, 152, .540, 132, .018, .035, .010, .0085, .75, 0.010);
        On(leg, "hamstrings", .845, -156, .540, -134, .018, .035, .010, .0085, .75, 0.010);
        double kq = G(1, .9);
        Flat(P(null, v(.104, .514, .046 * kq), v(.104, .490, .046 * kq), .021 * kq, .022 * kq, .018 * kq, 0.022), .5, Z);   // kneecap
        P(null, v(.104, .478, .036 * kq), v(.104, .436, .031 * kq), .010, .009, .010, 0.022);
        On(leg, "calves", .452, -148, .262, -164, .012, .035 * kq, .008, .0095, .75, 0.009);
        On(leg, "calves", .452, 146, .285, 160, .012, .032 * kq, .008, .0085, .75, 0.009);
        On(leg, null, .430, 28, .180, 8, .010, .016, .007, .005, .8, 0.012);                       // shin muscle
        On(leg, null, .300, 118, .150, 128, .012, .018, .009, .004, .8, 0.012);                    // soleus
        P(null, v(.104 + .026 * kq, .098, -.012), v(.104 + .026 * kq, .090, -.012), .010, .010, .010, 0.012);
        P(null, v(.104 - .025 * kq, .104, -.006), v(.104 - .025 * kq, .096, -.006), .010, .010, .010, 0.012);

        // --- trainers: along z, outer, inner, top, below
        double sq = G(1, .92);
        double[][] sh = {
            R(-.072, .014, .014, .036, .02), R(-.058, .0300, .0290, .066, .02), R(-.030, .0350, .0335, .086, .02), R(.010, .0365, .0350, .086, .02), R(.045, .0400, .0365, .070, .02),
            R(.085, .0440, .0405, .055, .02), R(.118, .0430, .0410, .046, .02), R(.145, .0350, .0375, .038, .02), R(.162, .0220, .0270, .030, .02), R(.172, .0080, .0110, .020, .02) };
        double[][] so = {
            R(-.080, .012, .012, .016, .02), R(-.066, .0320, .0310, .021, .02), R(-.030, .0385, .0370, .022, .02), R(.030, .0410, .0370, .021, .02), R(.085, .0480, .0440, .020, .02),
            R(.122, .0470, .0445, .019, .02), R(.150, .0385, .0400, .019, .02), R(.168, .0240, .0290, .019, .02), R(.180, .0080, .0110, .018, .02) };
        foreach (double[][] t in new double[][][] { sh, so }) foreach (double[] r in t) { r[1] *= sq; r[2] *= sq; }
        V fo = v(.108, 0, 0);
        Lo(fo, Z, X, Y, 2.6, 0.012, sh);
        Lo(fo, Z, X, Y, 3.4, 0.004, so);
        P(null, v(.104, .100, -.014), v(.105, .070, -.012), .036 * sq, .038 * sq, .036 * sq, 0.012);

        // --- head
        chain = 1;
        double hx = G(1, .95);
        B(v(0, 1.714, -.020), v(.0765 * hx, .086, .094), .03);
        B(v(0, 1.700, .026), v(.0640 * hx, .072, .064), .024);
        B(v(0, 1.640, .026), v(G(.0570, .0510), G(.064, .061), G(.056, .054)), .024);
        B(v(.030, 1.648, .044), v(G(.0290, .0290), .0330, G(.0330, .0340)), .030);                                                  // fills the cheek
        P(null, v(G(.0515, .0430), 1.636, -.006), v(.012, G(1.590, 1.592), .068), G(.0165, .0120), G(.0155, .0125), .0130, .026);      // jaw
        B(v(0, G(1.590, 1.592), .074), v(G(.0200, .0150), .0135, .0135), .016);                                                     // chin
        P(null, v(.044, 1.668, .055), v(.0635 * hx, 1.674, .014), .0140, .0140, .0100, .030);                                        // cheekbone
        P(null, v(.010, 1.7075, .0865), v(.044, 1.7085, .0690), G(.0100, .0070), G(.0105, .0075), .0080, .016);                       // brow
        Ball socket = B(v(.0325, 1.6880, .0975), v(.0190, .0125, .0150), .014); socket.op = 1;
        P(null, v(0, 1.7010, .0880), v(0, 1.6600, G(.1065, .1025)), .0060, .0064, G(.0090, .0072), .012);                             // nose
        P(null, v(G(.0090, .0074), 1.6550, .0945), v(G(.0095, .0080), 1.6545, .0915), G(.0066, .0054), G(.0066, .0054), .0060, .009); // nostril wings
        B(v(.0320, 1.6880, .0725), v(.0150, .0140, .0145), .003);                                                                   // eyeball
        P(null, v(.0205, 1.6915, .0845), v(.0440, 1.6920, .0760), .0030, .0040, .0028, .004);                                        // upper lid
        P(null, v(.0220, 1.6815, .0830), v(.0425, 1.6825, .0755), .0026, .0030, .0024, .005);                                        // lower lid
        B(v(0, 1.6220, .0720), v(.0260, .0200, .0165), .016);                                                                       // around the mouth
        P(null, v(0, 1.6262, .0868), v(.0195, 1.6230, .0775), G(.0046, .0052), G(.0044, .0052), .0030, .010);                         // lips
        P(null, v(0, 1.6172, .0862), v(.0170, 1.6198, .0780), G(.0054, .0062), G(.0050, .0058), .0030, .010);
        Prim ear = P(null, v(.0745 * hx, 1.7010, -.0180), v(.0730 * hx, 1.6540, -.0080), .0170, .0165, .0090, .004); Flat(ear, .36, v(1, 0, .42));
        Ball concha = B(v(.0830 * hx, 1.6810, -.0060), v(.0060, .0140, .0080), .004); concha.op = 1;

        all = new List<Shape>(skin); all.AddRange(mus);
        // Direction across the fibres of each muscle, for the shader's fibre lines.
        foreach (Shape s in mus)
        {
            Prim p = s as Prim; if (p == null) continue;
            V o = p.n; V mid = (p.a + p.b) * .5;
            if (p.f == 1) o = p.chain == 2 ? mid - (S + D * V.Dot(mid - S, D)) : p.chain == 3 ? v(mid.x - .103, 0, mid.z) : v(mid.x * .4, .4, mid.z);
            p.side = V.Cross((p.b - p.a).Norm(), o.Norm()).Norm();
        }
    }

    static double Smin(double a, double b, double k) { double h = Math.Max(k - Math.Abs(a - b), 0) / k; return Math.Min(a, b) - h * h * k * 0.25; }
    static double SS(double a, double b, double x) { double t = Math.Max(0, Math.Min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

    // ---- hair: a shell around the skull that ends at the hairline
    static double Hairline(V p)
    {
        // Height of the hairline as a function of z (front to back), seen from the side.
        double z = p.z, y;
        if (!fem) y = 1.752 + SS(.030, .075, z) * .012 - SS(.052, .024, z) * .062 + SS(.018, .004, z) * .022 - SS(-.022, -.042, z) * .066 - SS(-.060, -.100, z) * .010;
        else y = 1.758 + SS(.030, .075, z) * .008 - SS(.050, .022, z) * .056 + SS(.016, .002, z) * .018 - SS(-.022, -.044, z) * .056;
        return p.y - y;
    }
    static double HairDist(V p)
    {
        V q = p - v(0, 1.722, -.021);
        double an = Math.Atan2(p.x, p.y - 1.70), top = SS(1.745, 1.79, p.y);
        double grow = G(.0050 + top * (.0125 + .0060 * SS(-.03, .05, p.z) + .0016 * Math.Sin(an * 15 + p.z * 70) + .0011 * Math.Sin(an * 33 - p.z * 45)), .0065);
        Ball b = new Ball(); b.c = v(0, 1.716, -.020); b.r = v(.0765 * G(1, .95) + grow * .7, .086 + grow, .094 + grow);
        double d = b.Dist(p);
        double hl = -Hairline(p);                 // positive below the hairline
        double k = .010, h = Math.Max(k - Math.Abs(d - hl), 0) / k;
        d = Math.Max(d, hl) + h * h * k * .25;
        if (fem)
        {
            Ball bun = new Ball(); bun.c = v(0, 1.812, -.062); bun.r = v(.036, .030, .036);
            d = Smin(d, bun.Dist(p), .008);
        }
        return d;
    }

    // ---- clothes: positive inside, distance to the nearest edge in metres
    static double Cloth(V p)
    {
        if (p.y > 1.56) return -1;
        if (p.y < .2 && p.x < .3) return .102 + Math.Max(0, -p.z) * .22 + Math.Max(0, p.z - .02) * .3 - p.y;
        double x = p.x;
        if (p.y < 1.14) return x > .27 ? -1 : Math.Min(G(1.018, 1.052) - Math.Max(0, p.z) * .13 - p.y, p.y - (G(.716, .756) + (x - .10) * .16));
        if (!fem) return -1;
        double neck, hole;
        double nz = p.z > -.02 ? .142 : .112, ex = x / .084, ey = (p.y - 1.525) / nz; double e = Math.Sqrt(ex * ex + ey * ey); neck = (e - 1) * .07;
        ex = (x - S.x) / .052; ey = (p.y - 1.448) / .082; e = Math.Sqrt(ex * ex + ey * ey); hole = (e - 1) * .052;
        return Math.Min(Math.Min(p.y - 1.262, S.x - .012 - x + (p.y < 1.37 ? .05 : 0)), Math.Min(neck, hole));
    }

    static double Raw(V p, out double hair)
    {
        double d = 10;
        for (int i = 0; i < skin.Count; i++)
        {
            Shape s = skin[i]; double e = s.Dist(p);
            if (s.op == 0) d = Smin(d, e, s.k); else d = -Smin(-d, e, s.k);
        }
        double m = 10;
        for (int i = 0; i < mus.Count; i++) m = Smin(m, mus[i].Dist(p), mus[i].k);
        d = Smin(d, m, fem ? .022 : .013);
        hair = 10;
        if (p.y > 1.56) { hair = HairDist(p); d = Smin(d, hair, .004); }
        return d;
    }
    public static double Sdf(V p)
    {
        p.x = Math.Abs(p.x); double h, d = Raw(p, out h);
        double c = Cloth(p);
        if (c > -.006) d -= (p.y < .2 ? .0012 : .0026) * SS(-.0050, .0030, c);
        return Math.Max(d, -p.y);
    }
    static V Grad(V p, double h)
    {
        return new V(Sdf(v(p.x + h, p.y, p.z)) - Sdf(v(p.x - h, p.y, p.z)), Sdf(v(p.x, p.y + h, p.z)) - Sdf(v(p.x, p.y - h, p.z)), Sdf(v(p.x, p.y, p.z + h)) - Sdf(v(p.x, p.y, p.z - h))) * (1 / (2 * h));
    }

    // Bone weights for the left half (bones 0-4 centre, 5-16 left).
    static float[] Bones(V p)
    {
        double[] dc = { 10, 10, 10, 10 };
        foreach (Shape q in all) if (q.op == 0) dc[q.chain] = Math.Min(dc[q.chain], q.Dist(p));
        if (p.y > 1.56) dc[1] = Math.Min(dc[1], HairDist(p));
        double toSpine = SS(1.00, 1.12, p.y), toChest = SS(1.15, 1.29, p.y), toNeck = SS(1.47, 1.53, p.y) * (1 - SS(0.06, 0.11, p.x));
        double head = SS(-0.02, 0.02, Math.Min(dc[0], dc[2]) - dc[1]), toHead = Math.Max(head * SS(1.55, 1.575, p.y), SS(1.575, 1.63, p.y));
        double[] t = new double[17];
        t[0] = 1 - toSpine; t[1] = toSpine * (1 - toChest); t[2] = toChest * (1 - toNeck); t[3] = toNeck;
        double cl = SS(0.04, 0.14, p.x) * SS(1.33, 1.45, p.y) * 0.8 * t[2];
        t[2] -= cl; t[5] = cl;
        for (int i = 0; i < 17; i++) t[i] *= 1 - toHead;
        t[4] = toHead;
        double s = V.Dot(p - S, D), o = V.Dot(p - S, U);
        double arm = SS(-0.03, 0.03, Math.Min(dc[0], dc[3]) - dc[2]) * SS(-0.055, 0.060, s);
        if (s > 0.30 && dc[2] < dc[0] && dc[2] < dc[3]) arm = 1;
        double[] a = new double[17];
        double elbow = SS(UARM - 0.034, UARM + 0.034, s), twU = SS(0.03, 0.24, s), twF = SS(UARM + 0.03, UARM + FARM - 0.02, s);
        double wrist = SS(UARM + FARM - 0.016, UARM + FARM + 0.016, s), ks = UARM + FARM + PALM;
        bool thumb = (p.z > 0.028 * G(1, .87) && o < -0.0108) || s < ks - 0.006;
        double f1 = thumb ? 0 : SS(ks - 0.008, ks + 0.010, s), f2 = thumb ? 0 : SS(ks + FING - 0.008, ks + FING + 0.008, s);
        a[6] = (1 - elbow) * (1 - twU); a[7] = (1 - elbow) * twU;
        a[8] = elbow * (1 - wrist) * (1 - twF); a[9] = elbow * (1 - wrist) * twF;
        a[10] = wrist * (1 - f1); a[11] = wrist * f1 * (1 - f2); a[12] = wrist * f1 * f2;
        double lg = SS(-0.035, 0.035, dc[0] - dc[3]) * (1 - SS(0.855, 1.005, p.y));
        if (p.y < 0.80 && p.x < 0.22) lg = 1;
        double[] l = new double[17];
        double knee = 1 - SS(0.455, 0.545, p.y), ankle = 1 - SS(0.075, 0.125, p.y), toe = SS(0.090, 0.130, p.z) * ankle;
        l[13] = 1 - knee; l[14] = knee * (1 - ankle); l[15] = ankle * (1 - toe); l[16] = ankle * toe;
        float[] w = new float[29];
        for (int i = 0; i < 17; i++) w[i] = (float)((t[i] * (1 - lg) + l[i] * lg) * (1 - arm) + a[i] * arm);
        return w;
    }

    static void Top(double[] w, byte[] ids, byte[] vals, bool normalize)
    {
        double[] c = (double[])w.Clone(); double sum = 0; double[] pick = new double[4];
        for (int j = 0; j < 4; j++)
        {
            int best = 0; for (int i = 1; i < c.Length; i++) if (c[i] > c[best]) best = i;
            pick[j] = Math.Max(0, c[best]); ids[j] = (byte)(pick[j] < .004 ? 0 : best); sum += pick[j]; c[best] = -1;
        }
        if (!normalize || sum < 1e-9) sum = 1;
        for (int j = 0; j < 4; j++) vals[j] = (byte)Math.Round(255 * Math.Min(1, pick[j] / sum));
    }

    class Part { public byte[] vert; public int n; public List<int> tri = new List<int>(), seam = new List<int>(); }

    /// Meshes one box of the left half. "keep" decides which cells belong to this part.
    static Part Mesh(V lo, V hi, double h, Func<V, bool> keep, int smooth, bool hand)
    {
        int nx = (int)((hi.x - lo.x) / h) + 2, ny = (int)((hi.y - lo.y) / h) + 2, nz = (int)((hi.z - lo.z) / h) + 2;
        float[] g = new float[nx * ny * nz];
        const int BL = 6; int bx = (nx + BL - 1) / BL, by = (ny + BL - 1) / BL, bz = (nz + BL - 1) / BL;
        // Skip blocks that are clearly empty or solid.
        Parallel.For(0, bx, ib =>
        {
            for (int jb = 0; jb < by; jb++) for (int kb = 0; kb < bz; kb++)
                {
                    int i1 = Math.Min(nx, ib * BL + BL), j1 = Math.Min(ny, jb * BL + BL), k1 = Math.Min(nz, kb * BL + BL);
                    double c = Sdf(v(lo.x + (ib * BL + BL * .5) * h, lo.y + (jb * BL + BL * .5) * h, lo.z + (kb * BL + BL * .5) * h));
                    bool far = Math.Abs(c) > h * BL * 1.9 + .012;
                    for (int i = ib * BL; i < i1; i++) for (int j = jb * BL; j < j1; j++) for (int k = kb * BL; k < k1; k++)
                                g[(i * ny + j) * nz + k] = far ? (float)c : (float)Sdf(v(lo.x + i * h, lo.y + j * h, lo.z + k * h));
                }
        });
        int[] idx = new int[g.Length]; for (int i = 0; i < idx.Length; i++) idx[i] = -1;
        List<V> pos = new List<V>(); int[] co = new int[8];
        for (int c = 0; c < 8; c++) co[c] = (((c & 1) * ny) + ((c >> 1) & 1)) * nz + ((c >> 2) & 1);
        for (int i = 0; i < nx - 1; i++) for (int j = 0; j < ny - 1; j++) for (int k = 0; k < nz - 1; k++)
                {
                    int b = (i * ny + j) * nz + k, mask = 0;
                    for (int c = 0; c < 8; c++) if (g[b + co[c]] < 0) mask |= 1 << c;
                    if (mask == 0 || mask == 255) continue;
                    V sum = v(0, 0, 0); int n = 0;
                    for (int c = 0; c < 8; c++) for (int ax = 0; ax < 3; ax++)
                        {
                            int c2 = c | (1 << ax); if (c2 == c) continue;
                            float d1 = g[b + co[c]], d2 = g[b + co[c2]]; if ((d1 < 0) == (d2 < 0)) continue;
                            double t = d1 / (d1 - d2); V q = v(c & 1, (c >> 1) & 1, (c >> 2) & 1);
                            if (ax == 0) q.x = t; else if (ax == 1) q.y = t; else q.z = t;
                            sum = sum + q; n++;
                        }
                    sum = sum * (1.0 / n);
                    V p = v(lo.x + (i + sum.x) * h, lo.y + (j + sum.y) * h, lo.z + (k + sum.z) * h);
                    if (!keep(p)) continue;
                    idx[b] = pos.Count; pos.Add(p);
                }
        int N = pos.Count; Part o = new Part(); o.n = N;
        if (N > 32767) throw new Exception("Too many vertices: " + N);
        int[] step = { ny * nz, nz, 1 }; bool sym = lo.x == 0;
        for (int i = 0; i < nx - 1; i++) for (int j = 1; j < ny - 1; j++) for (int k = 1; k < nz - 1; k++)
                {
                    int b = (i * ny + j) * nz + k;
                    for (int ax = 0; ax < 3; ax++)
                    {
                        bool s1 = g[b] < 0, s2 = g[b + step[ax]] < 0; if (s1 == s2) continue;
                        int a1 = (ax + 1) % 3, a2 = (ax + 2) % 3; bool seam = i == 0 && ax != 0; if (seam && !sym) continue;
                        // Cells at i = -1 are the mirror images of the cells at i = 0.
                        int[] q = new int[4]; int[][] off = { new int[] { 0, 0 }, new int[] { 1, 0 }, new int[] { 1, 1 }, new int[] { 0, 1 } }; bool ok = true;
                        for (int c = 0; c < 4; c++)
                        {
                            int cell = b, mir = 0;
                            if (off[c][0] == 1) { if (a1 == 0 && i == 0) mir = N; else cell -= step[a1]; }
                            if (off[c][1] == 1) { if (a2 == 0 && i == 0) mir = N; else cell -= step[a2]; }
                            if (idx[cell] < 0) { ok = false; break; }
                            q[c] = idx[cell] + mir;
                        }
                        if (!ok) continue;
                        List<int> t = seam ? o.seam : o.tri;
                        if (s1) t.AddRange(new int[] { q[0], q[1], q[2], q[0], q[2], q[3] }); else t.AddRange(new int[] { q[0], q[2], q[1], q[0], q[3], q[2] });
                    }
                }
        V[] P2 = pos.ToArray(), nor = new V[N]; double[] ao = new double[N]; byte[] cloth = new byte[N], fibre = new byte[N];
        float[][] bw = new float[2 * N][]; byte[][] mi = new byte[N][], mw = new byte[N][];
        Parallel.For(0, N, i =>
        {
            V p = P2[i];
            for (int it = 0; it < 6; it++)
            {
                V gr = Grad(p, 0.0008); double gl = Math.Max(0.4, gr.Len()), d = Sdf(p) / (gl * gl);
                d = Math.Max(-h * .35, Math.Min(h * .35, d)); p = p - gr * d;
            }
            if ((p - P2[i]).Len() < h * 1.2) P2[i] = p; else p = P2[i];
            if (p.x < 0) { p.x = 0; P2[i] = p; }
            V n = Grad(p, Math.Min(.0018, h * .4)).Norm(); nor[i] = n;
            double occ = 0, wt = 1, tot = 0;
            for (int s = 1; s <= 7; s++)
            {
                double r = .0022 * s * s * .8 + .002;
                occ += wt * Math.Max(0, 1 - Math.Max(0, Sdf(p + n * r)) / r); tot += wt; wt *= .86;
            }
            ao[i] = Math.Max(0, 1 - 1.2 * occ / tot);
            bw[i] = Bones(p);
            V a = p; a.x = Math.Abs(a.x); double hd, raw = Raw(a, out hd);
            double cl = Cloth(a);
            // On the head the same byte tells hair from skin.
            if (a.y > 1.56) { double other = 10; foreach (Shape s in skin) if (s.chain == 1 && s.op == 0) other = Math.Min(other, s.Dist(a)); cl = (other - hd) * 2.2; }
            cloth[i] = (byte)Math.Round(127.5 + 127.5 * Math.Max(-1, Math.Min(1, cl / .03)));
            double[] dm = new double[16]; for (int m = 0; m < 16; m++) dm[m] = 1;
            double sk = 1, near = 1; Prim np = null;
            foreach (Shape s in skin) if (s.op == 0) sk = Math.Min(sk, s.Dist(a) + (s is Loft ? .0075 : .004));
            foreach (Shape s in mus) { double d = s.Dist(a); if (d < dm[s.muscle]) dm[s.muscle] = d; if (d < near && s is Prim) { near = d; np = (Prim)s; } }
            fibre[i] = np == null ? (byte)128 : (byte)Math.Round(128 + 127 * Math.Max(-1, Math.Min(1, V.Dot(a - np.a, np.side) / .06)));
            double mn = sk; foreach (double d in dm) mn = Math.Min(mn, d);
            const double sh = .0016; double su = Math.Exp(-(sk - mn) / sh); double[] ww = new double[16];
            for (int m = 0; m < 16; m++) { ww[m] = Math.Exp(-(dm[m] - mn) / sh); su += ww[m]; }
            for (int m = 0; m < 16; m++) ww[m] /= su;
            mi[i] = new byte[4]; mw[i] = new byte[4]; Top(ww, mi[i], mw[i], false);
        });
        // Diffuse the bone weights over the whole (mirrored) surface so joints bend smoothly.
        for (int i = 0; i < N; i++) { float[] m = new float[29]; for (int b = 0; b < 29; b++) m[b < 5 ? b : b < 17 ? b + 12 : b - 12] = bw[i][b]; bw[N + i] = m; }
        List<int>[] nb = new List<int>[2 * N]; for (int i = 0; i < 2 * N; i++) nb[i] = new List<int>(8);
        Action<int, int> link = (x, y) => { if (!nb[x].Contains(y)) nb[x].Add(y); if (!nb[y].Contains(x)) nb[y].Add(x); };
        for (int t = 0; t < o.tri.Count; t += 3) for (int c = 0; c < 3; c++) { int x = o.tri[t + c], y = o.tri[t + (c + 1) % 3]; link(x, y); link(x + N, y + N); }
        for (int t = 0; t < o.seam.Count; t += 3) for (int c = 0; c < 3; c++) link(o.seam[t + c], o.seam[t + (c + 1) % 3]);
        for (int it = 0; it < smooth; it++)
        {
            float[][] nw = new float[2 * N][];
            Parallel.For(0, 2 * N, i =>
            {
                float[] r = new float[29];
                // Fingers need crisp weights, otherwise they stick together.
                bool tip = hand && V.Dot(P2[i % N] - S, D) > UARM + FARM + .03; float self = nb[i].Count == 0 ? 1f : tip ? .85f : .4f, f = (1 - self) / Math.Max(1, nb[i].Count);
                for (int b = 0; b < 29; b++) r[b] = bw[i][b] * self;
                foreach (int j in nb[i]) for (int b = 0; b < 29; b++) r[b] += bw[j][b] * f;
                nw[i] = r;
            });
            bw = nw;
        }
        o.vert = new byte[N * 28];
        for (int i = 0; i < N; i++)
        {
            V p = P2[i]; int e = i * 28; double[] q = { (p.x + 1) / 2, (p.y + .1) / 2, (p.z + 1) / 2 };
            for (int c = 0; c < 3; c++) { int u = (int)Math.Round(q[c] * 65535); o.vert[e + c * 2] = (byte)(u & 255); o.vert[e + c * 2 + 1] = (byte)(u >> 8); }
            o.vert[e + 6] = (byte)Math.Round(255 * ao[i]); o.vert[e + 7] = cloth[i];
            o.vert[e + 8] = (byte)(sbyte)Math.Round(127 * nor[i].x); o.vert[e + 9] = (byte)(sbyte)Math.Round(127 * nor[i].y); o.vert[e + 10] = (byte)(sbyte)Math.Round(127 * nor[i].z); o.vert[e + 11] = fibre[i];
            byte[] ids = new byte[4], vals = new byte[4]; double[] ww = new double[29]; for (int b = 0; b < 29; b++) ww[b] = bw[i][b];
            Top(ww, ids, vals, true);
            for (int c = 0; c < 4; c++) { o.vert[e + 12 + c] = ids[c]; o.vert[e + 16 + c] = vals[c]; o.vert[e + 20 + c] = mi[i][c]; o.vert[e + 24 + c] = mw[i][c]; }
        }
        return o;
    }

    // Every byte column is stored on its own as differences, which deflate packs very well.
    static void Pack(Stream z, Part p)
    {
        for (int c = 0; c < 28; c++)
        {
            byte prev = 0;
            if (c < 6)
            {
                if ((c & 1) == 1) continue;
                byte[] lo = new byte[p.n], hi = new byte[p.n]; int last = 0;
                for (int i = 0; i < p.n; i++) { int u = p.vert[i * 28 + c] | p.vert[i * 28 + c + 1] << 8, d = (short)(u - last), s = (d << 1) ^ (d >> 31); last = u; lo[i] = (byte)(s & 255); hi[i] = (byte)(s >> 8 & 255); }
                z.Write(lo, 0, p.n); z.Write(hi, 0, p.n); continue;
            }
            byte[] col = new byte[p.n]; for (int i = 0; i < p.n; i++) { byte u = p.vert[i * 28 + c]; col[i] = (byte)(u - prev); prev = u; }
            z.Write(col, 0, p.n);
        }
        foreach (List<int> t in new List<int>[] { p.tri, p.seam })
        {
            byte[] lo = new byte[t.Count], hi = new byte[t.Count]; int last = 0;
            for (int i = 0; i < t.Count; i++) { int d = (short)(t[i] - last), s = (d << 1) ^ (d >> 31); last = t[i]; lo[i] = (byte)(s & 255); hi[i] = (byte)(s >> 8 & 255); }
            z.Write(lo, 0, lo.Length); z.Write(hi, 0, hi.Length);
        }
    }

    public static string Run(string outPath, bool female, double scale)
    {
        fem = female; Build();
        double sw = UARM + FARM - .055, ov = .006; Func<V, double> along = p => V.Dot(p - S, D);
        Func<V, bool> isHand = p => p.x > .45;
        Part[] parts = {
            Mesh(v(0, .13, -.20), v(.72, 1.58, .20), .0068 * scale, p => p.y > .150 - ov && p.y < 1.548 + ov && (p.x < .3 || along(p) < sw + ov), 9, false),
            Mesh(v(0, 1.52, -.16), v(.12, 1.90, .15), .0040 * scale, p => p.y > 1.548 - ov, 22, false),
            Mesh(v(.50, .92, -.08), v(.82, 1.18, .10), .0031 * scale, p => along(p) > sw - ov, 14, true),
            Mesh(v(.03, -.02, -.12), v(.19, .20, .20), .0046 * scale, p => p.y < .150 + ov, 16, false) };
        MemoryStream ms = new MemoryStream();
        using (DeflateStream z = new DeflateStream(ms, CompressionLevel.Optimal, true)) foreach (Part p in parts) Pack(z, p);
        V E = S + D * UARM, W = S + D * (UARM + FARM), K = S + D * (UARM + FARM + PALM), F = S + D * (UARM + FARM + PALM + FING);
        V[] bp = { v(0, 0.93, 0), v(0, 1.07, -0.02), v(0, 1.22, -0.03), v(0, 1.50, -0.025), v(0, 1.60, -0.005), v(0.03, 1.47, -0.005), S, S, E, E, W, K, F, H, KN, A, BALL };
        int[] par = { -1, 0, 1, 2, 3, 2, 5, 5, 7, 7, 9, 10, 11, 0, 13, 14, 15 };
        CultureInfo ci = CultureInfo.InvariantCulture; StringBuilder sb = new StringBuilder("{\"version\":2,\"kind\":\"" + (fem ? "f" : "m") + "\",\"height\":1.8,\"bones\":[");
        for (int i = 0; i < 29; i++)
        {
            bool right = i >= 17; int s = right ? i - 12 : i, pa = par[s]; if (right && pa >= 5) pa += 12;
            string nm = s < 5 ? BoneNames[s] : (right ? "R_" : "L_") + BoneNames[s];
            sb.AppendFormat(ci, "{0}{{\"name\":\"{1}\",\"parent\":{2},\"pos\":[{3:0.####},{4:0.####},{5:0.####}]}}", i == 0 ? "" : ",", nm, pa, right ? -bp[s].x : bp[s].x, bp[s].y, bp[s].z);
        }
        sb.Append("],\"muscles\":[\"" + string.Join("\",\"", Muscles) + "\"],\"stride\":28,\"parts\":[");
        int tv = 0, tt = 0;
        for (int i = 0; i < parts.Length; i++) { sb.AppendFormat("{0}[{1},{2},{3}]", i == 0 ? "" : ",", parts[i].n, parts[i].tri.Count, parts[i].seam.Count); tv += parts[i].n * 2; tt += (parts[i].tri.Count * 2 + parts[i].seam.Count) / 3; }
        sb.Append("],\"mesh\":\"" + Convert.ToBase64String(ms.ToArray()) + "\"}");
        File.WriteAllText(outPath, sb.ToString(), new UTF8Encoding(false));
        return (fem ? "female " : "male ") + tv + " vertices, " + tt + " triangles, " + sb.Length / 1024 + " KB";
    }
}
