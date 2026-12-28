struct Calc;

impl Calc {
    fn one(&self, a: i32) -> i32 {
        let b1 = a * 1;
        let c1 = b1 + 1;
        c1 - 1
    }

    fn two(&self, a: i32) -> i32 {
        let b2 = a * 2;
        let c2 = b2 + 20;
        c2 - 1
    }

    fn three(&self, a: i32) -> i32 {
        let b3 = a * 3;
        let c3 = b3 + 3;
        c3 - 1
    }
}
