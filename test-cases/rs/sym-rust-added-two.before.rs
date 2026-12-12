struct Calc;

impl Calc {
    fn one(&self, a: i32) -> i32 {
        let b1 = a * 1;
        let c1 = b1 + 1;
        c1 - 1
    }
}
